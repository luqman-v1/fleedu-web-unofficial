import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { api } from '$lib/server/fleedu';
import { errorResponse } from '$lib/server/http';
import { normalizeActivityTypes } from '$lib/server/normalize';
import { sessionFromCookies } from '$lib/server/session';

export const GET: RequestHandler = async ({ cookies }) => {
	const session = sessionFromCookies(cookies);
	if (!session) {
		return json({ error: 'Silakan login ulang.' }, { status: 401 });
	}

	try {
		const payload = await api('/parents/dropdown/activity/type/list', {}, session);
		return json({ types: normalizeActivityTypes(payload) });
	} catch (error) {
		return errorResponse(error);
	}
};
