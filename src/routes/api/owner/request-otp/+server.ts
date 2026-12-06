import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ApiError, requestOtp } from '$lib/server/fleedu';
import { errorResponse } from '$lib/server/http';
import { isRecord } from '$lib/server/json';
import { normalizePhone } from '$lib/phone';

/** Meminta kode OTP untuk sesi owner. */
export const POST: RequestHandler = async ({ request }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return errorResponse(new ApiError(400, 'Permintaan tidak valid.'));
	}

	const phone = isRecord(body) ? normalizePhone(body.phone_number) : '';
	if (!phone) {
		return json({ error: 'Nomor HP tidak valid.' }, { status: 400 });
	}

	try {
		await requestOtp(phone);
		return json({ ok: true, phone });
	} catch (error) {
		return errorResponse(error);
	}
};
