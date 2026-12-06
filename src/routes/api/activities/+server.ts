import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { api, type Query } from '$lib/server/fleedu';
import { errorResponse } from '$lib/server/http';
import { normalizeActivityPage } from '$lib/server/normalize';
import { sessionFromCookies } from '$lib/server/session';

function clampInt(value: string | null, min: number, max: number, fallback: number): number {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export const GET: RequestHandler = async ({ cookies, url }) => {
	const session = sessionFromCookies(cookies);
	if (!session) {
		return json({ error: 'Silakan login ulang.' }, { status: 401 });
	}

	const page = clampInt(url.searchParams.get('page'), 1, 500, 1);
	const limit = clampInt(url.searchParams.get('limit'), 1, 20, 10);
	const studentId = (url.searchParams.get('student_id') ?? '').trim();
	const typeId = (url.searchParams.get('activity_type_id') ?? '').trim();
	const date = (url.searchParams.get('date') ?? '').trim();

	if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
		return json({ error: 'Format tanggal harus YYYY-MM-DD.' }, { status: 400 });
	}

	const query: Query = {
		page,
		limit,
		sort_by: date ? 'activity_time' : 'created_time',
		sort_type: 'DESC'
	};
	if (studentId) query.student_id = studentId;
	if (typeId) query.activity_type_id = typeId;
	if (date) query.date = date;

	try {
		const payload = await api('/parents/v2/activity/list', { query }, session);
		return json(normalizeActivityPage(payload, page, limit));
	} catch (error) {
		return errorResponse(error);
	}
};
