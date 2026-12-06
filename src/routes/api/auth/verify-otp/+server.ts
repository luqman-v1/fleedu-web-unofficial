import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ApiError, submitOtp } from '$lib/server/fleedu';
import { errorResponse } from '$lib/server/http';
import { isRecord } from '$lib/server/json';
import { createSession, sessionCookieSecure, setSessionCookie } from '$lib/server/session';
import { accessMode } from '$lib/server/owner';
import { normalizePhone } from '$lib/phone';

function readOtp(value: unknown): string {
	if (typeof value === 'string') return value.replace(/\D/g, '').slice(0, 8);
	if (typeof value === 'number' && Number.isFinite(value)) {
		return String(value).replace(/\D/g, '').slice(0, 8);
	}
	return '';
}

export const POST: RequestHandler = async ({ request, cookies }) => {
	if (accessMode() === 'owner') {
		return json(
			{ error: 'Mode pemilik aktif. Gunakan halaman masuk pemilik.' },
			{ status: 403 }
		);
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return errorResponse(new ApiError(400, 'Body JSON tidak valid.'));
	}

	const phone = isRecord(body) ? normalizePhone(body.phone_number) : '';
	const otp = isRecord(body) ? readOtp(body.otp) : '';

	if (!phone) {
		return json(
			{ error: 'Nomor HP tidak valid. Gunakan format 08xxxxxxxxxx.' },
			{ status: 400 }
		);
	}
	if (otp.length < 4) {
		return json({ error: 'Kode OTP tidak valid.' }, { status: 400 });
	}

	try {
		const tokens = await submitOtp(phone, otp);
		const session = createSession(tokens);
		setSessionCookie(cookies, session, sessionCookieSecure(request));
		return json({ ok: true });
	} catch (error) {
		return errorResponse(error);
	}
};
