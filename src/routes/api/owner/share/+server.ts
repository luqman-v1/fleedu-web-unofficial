import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isRecord } from '$lib/server/json';
import { createShareLink, deleteShareLink, listShareLinks } from '$lib/server/owner';
import { sessionFromCookies } from '$lib/server/session';

/** Daftar tautan berbagi milik sesi owner saat ini. */
export const GET: RequestHandler = async ({ cookies }) => {
	const session = sessionFromCookies(cookies);
	if (!session) {
		return json({ error: 'Silakan login ulang.' }, { status: 401 });
	}
	return json({ links: listShareLinks(session.id) });
};

/** Membuat tautan berbagi baru untuk sesi owner saat ini. */
export const POST: RequestHandler = async ({ request, cookies, url }) => {
	const session = sessionFromCookies(cookies);
	if (!session) {
		return json({ error: 'Silakan login ulang.' }, { status: 401 });
	}

	let body: unknown = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}

	const label = isRecord(body) && typeof body.label === 'string' ? body.label.trim() : '';
	const days = isRecord(body) && typeof body.days === 'number' ? body.days : undefined;
	const maxUses = isRecord(body) && typeof body.max_uses === 'number' ? body.max_uses : undefined;

	// Origin memakai host yang sedang diakses supaya tautan langsung bisa dibuka.
	const origin = `${url.protocol}//${url.host}`;

	const link = createShareLink(session.id, { label, origin, days, maxUses });
	return json({ link }, { status: 201 });
};

/** Menarik satu tautan berbagi. */
export const DELETE: RequestHandler = async ({ request, cookies }) => {
	const session = sessionFromCookies(cookies);
	if (!session) {
		return json({ error: 'Silakan login ulang.' }, { status: 401 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Permintaan tidak valid.' }, { status: 400 });
	}

	const token = isRecord(body) && typeof body.token === 'string' ? body.token.trim() : '';
	if (!token) {
		return json({ error: 'Tautan tidak valid.' }, { status: 400 });
	}

	if (!deleteShareLink(token, session.id)) {
		return json({ error: 'Tautan tidak ditemukan.' }, { status: 404 });
	}
	return json({ ok: true });
};
