import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ApiError, requestOtp } from '$lib/server/fleedu';
import { errorResponse } from '$lib/server/http';
import { isRecord } from '$lib/server/json';
import { normalizePhone } from '$lib/phone';
import { accessMode } from '$lib/server/owner';

export const POST: RequestHandler = async ({ request }) => {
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
	if (!phone) {
		return json(
			{ error: 'Nomor HP tidak valid. Gunakan format 08xxxxxxxxxx.' },
			{ status: 400 }
		);
	}

	try {
		await requestOtp(phone);
		return json({ ok: true, phone });
	} catch (error) {
		return errorResponse(error);
	}
};
