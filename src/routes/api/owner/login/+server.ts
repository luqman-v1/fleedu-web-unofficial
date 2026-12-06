import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isRecord } from '$lib/server/json';
import {
	clearFailures,
	createOwnerGate,
	lockRemainingMs,
	ownerKeyMatches,
	recordFailure
} from '$lib/server/owner';
import {
	clearOwnerGateCookie,
	sessionCookieSecure,
	setOwnerGateCookie
} from '$lib/server/session';

const ATTEMPT_SCOPE = 'owner-key';

/**
 * Memverifikasi kunci owner dan menerbitkan izin sementara.
 *
 * Kunci dicek dengan perbandingan waktu-tetap dan diberi batas attempt per
 * alamat klien, sehingga kunci yang salah tidak bisa ditebak tanpa batas.
 */
export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Permintaan tidak valid.' }, { status: 400 });
	}

	const key = isRecord(body) && typeof body.key === 'string' ? body.key.trim() : '';
	if (!key) {
		return json({ error: 'Kunci belum diisi.' }, { status: 400 });
	}

	const subject = getClientAddress();
	const remaining = lockRemainingMs(ATTEMPT_SCOPE, subject);
	if (remaining > 0) {
		return json(
			{ error: `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(remaining / 1000)} detik.` },
			{ status: 429 }
		);
	}

	if (!ownerKeyMatches(key)) {
		recordFailure(ATTEMPT_SCOPE, subject);
		return json({ error: 'Kunci salah.' }, { status: 401 });
	}

	clearFailures(ATTEMPT_SCOPE, subject);
	const gate = createOwnerGate();
	setOwnerGateCookie(cookies, gate, sessionCookieSecure(request));
	return json({ ok: true });
};

export const DELETE: RequestHandler = async ({ cookies, request }) => {
	clearOwnerGateCookie(cookies, sessionCookieSecure(request));
	return json({ ok: true });
};
