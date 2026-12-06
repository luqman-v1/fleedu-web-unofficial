import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ApiError, submitOtp } from '$lib/server/fleedu';
import { errorResponse } from '$lib/server/http';
import { isRecord } from '$lib/server/json';
import { normalizePhone } from '$lib/phone';
import {
	findOrCreateOwnerSession,
	sessionCookieSecure,
	setSessionCookie
} from '$lib/server/session';

/**
 * Verifikasi OTP orang tua dan menerbitkan sesi owner.
 *
 * Sesi owner memakai token yang sama dengan sesi OTP biasa, hanya jenisnya
 * berbeda. Dengan begitu tautan berbagi yang menunjuk ke sesi owner tetap
 * berlaku, dan satu login cukup untuk semua jalur akses.
 */
export const POST: RequestHandler = async ({ request, cookies }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return errorResponse(new ApiError(400, 'Permintaan tidak valid.'));
	}

	const phone = isRecord(body) ? normalizePhone(body.phone_number) : '';
	const otp = isRecord(body) && typeof body.otp === 'string' ? body.otp.replace(/\D/g, '').slice(0, 8) : '';

	if (!phone) {
		return json({ error: 'Nomor HP tidak valid.' }, { status: 400 });
	}
	if (otp.length < 4) {
		return json({ error: 'Kode OTP tidak valid.' }, { status: 400 });
	}

	try {
		const tokens = await submitOtp(phone, otp);
		const session = findOrCreateOwnerSession(tokens);
		setSessionCookie(cookies, session, sessionCookieSecure(request));
		return json({ ok: true });
	} catch (error) {
		return errorResponse(error);
	}
};
