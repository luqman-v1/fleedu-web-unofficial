import { env } from '$env/dynamic/private';
import {
	firstText,
	isRecord,
	record,
	text,
	type JsonObject
} from './json';

const BASE = (env.FLEEDU_BASE_URL || 'https://api.fleedu.com').replace(/\/+$/, '');
const APP_VERSION = '1.38.2';
const BUNDLE_ID = 'com.pahlawan.anak';
const TIMEOUT_MS = 25_000;

export class ApiError extends Error {
	status: number;
	code?: string;

	constructor(status: number, message: string, code?: string) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.code = code;
	}
}

export class AuthError extends ApiError {
	constructor(message = 'Login Anda berakhir. Silakan login ulang.') {
		super(401, message, 'AUTH');
		this.name = 'AuthError';
	}
}

export type Tokens = { access: string; refresh: string };
export type TokenOwner = {
	tokens: Tokens;
	saveTokens?: (tokens: Tokens) => void;
};
export type Query = Record<string, string | number | boolean | null | undefined>;

type RequestOptions = {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	body?: unknown;
	query?: Query;
};

type RawResult = { ok: boolean; status: number; json: unknown };

function appHeaders(): Record<string, string> {
	return {
		accept: 'application/json',
		'content-type': 'application/json',
		'fleedu-app-version': APP_VERSION,
		'fleedu-app-os': 'android',
		'x-bundle-id': BUNDLE_ID
	};
}

function buildUrl(path: string, query?: Query): string {
	const url = new URL(BASE + path);
	if (query) {
		for (const [key, value] of Object.entries(query)) {
			if (value === undefined || value === null || value === '') continue;
			url.searchParams.set(key, String(value));
		}
	}
	return url.toString();
}

function dataOf(json: unknown): JsonObject {
	const root = record(json);
	return isRecord(root.data) ? root.data : root;
}

async function raw(path: string, options: RequestOptions, access?: string): Promise<RawResult> {
	let response: Response;
	try {
		response = await fetch(buildUrl(path, options.query), {
			method: options.method ?? 'GET',
			headers: {
				...appHeaders(),
				...(access ? { authorization: `Bearer ${access}` } : {})
			},
			body: options.body === undefined ? undefined : JSON.stringify(options.body),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch {
		throw new ApiError(502, 'Tidak bisa terhubung. Periksa koneksi lalu coba lagi.');
	}

	const body = await response.text();
	let json: unknown = null;
	if (body) {
		try {
			json = JSON.parse(body);
		} catch {
			json = null;
		}
	}
	return { ok: response.ok, status: response.status, json };
}

function messageFrom(json: unknown, fallback: string): string {
	const root = record(json);
	const data = record(root.data);
	return (
		firstText(root.message) ||
		firstText(root.error) ||
		firstText(data.message) ||
		firstText(data.error) ||
		firstText(root.errors) ||
		fallback
	);
}

function codeFrom(json: unknown): string | undefined {
	const root = record(json);
	const data = record(root.data);
	const code = root.code ?? data.code ?? root.error_code;
	return typeof code === 'string' ? code : undefined;
}

const refreshLocks = new WeakMap<TokenOwner, Promise<boolean>>();

async function refreshTokens(owner: TokenOwner): Promise<boolean> {
	const existing = refreshLocks.get(owner);
	if (existing) return existing;

	const task = (async () => {
		const result = await raw('/app/parents/refresh-token', {
			method: 'POST',
			body: { refresh_token: owner.tokens.refresh }
		});
		if (!result.ok) return false;

		const data = dataOf(result.json);
		const access = text(data.access_token);
		const refresh = text(data.refresh_token);
		if (!access || !refresh) return false;

		owner.tokens = { access, refresh };
		owner.saveTokens?.(owner.tokens);
		return true;
	})().finally(() => refreshLocks.delete(owner));

	refreshLocks.set(owner, task);
	return task;
}

/**
 * Memanggil API Fleedu. `T` ditentukan pemanggil; body divalidasi oleh
 * normalizer sebelum dipakai di UI.
 */
export async function api<T = unknown>(
	path: string,
	options: RequestOptions = {},
	owner?: TokenOwner
): Promise<T> {
	let result = await raw(path, options, owner?.tokens.access);

	if (result.status === 401 && owner) {
		const refreshed = await refreshTokens(owner);
		if (!refreshed) throw new AuthError();
		result = await raw(path, options, owner.tokens.access);
	}

	if (!result.ok) {
		if (result.status === 401) {
			throw new AuthError(messageFrom(result.json, 'Login Anda berakhir. Silakan login ulang.'));
		}
		throw new ApiError(
			result.status,
			messageFrom(result.json, 'Permintaan gagal. Coba lagi.'),
			codeFrom(result.json)
		);
	}

	return (result.json ?? {}) as T;
}

export async function requestOtp(phone: string): Promise<void> {
	await api('/parents/get-otp', { method: 'POST', body: { phone_number: phone } });
}

export async function submitOtp(phone: string, otp: string): Promise<Tokens> {
	const json = await api('/app/parents/submit-otp', {
		method: 'POST',
		body: { phone_number: phone, otp, device_token: '' }
	});
	const data = dataOf(json);
	const access = text(data.access_token);
	const refresh = text(data.refresh_token);
	if (!access || !refresh) {
		throw new ApiError(502, 'Login gagal. Coba lagi.');
	}
	return { access, refresh };
}

export async function logoutRemote(owner: TokenOwner): Promise<void> {
	try {
		await api('/app/parents/logout', { method: 'POST', body: { device_token: '' } }, owner);
	} catch {
		// Logout lokal tetap dilakukan walau server tidak bisa dihubungi.
	}
}
