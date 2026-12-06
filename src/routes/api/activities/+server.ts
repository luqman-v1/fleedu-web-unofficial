import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { api, type Query } from '$lib/server/fleedu';
import { errorResponse } from '$lib/server/http';
import { normalizeActivityPage, normalizeProfile } from '$lib/server/normalize';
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

	try {
		// `student_id` dari klien hanya filter, bukan keputusan otorisasi.
		// Profil orang tua yang sudah masuk adalah otoritas atas anak mana
		// yang boleh diakses, jadi nilainya diperiksa dulu sebelum diteruskan.
		if (studentId) {
			const profilePayload = await api('/parents/profile/info', {}, session);
			const profile = normalizeProfile(profilePayload);
			const allowed = new Set(profile.students.map((student) => student.id));

			if (!allowed.has(studentId)) {
				return json({ error: 'Anak tidak ditemukan.' }, { status: 400 });
			}
			query.student_id = studentId;
		}

		if (typeId) query.activity_type_id = typeId;
		if (date) query.date = date;

		const payload = await api('/parents/v2/activity/list', { query }, session);
		return json(normalizeActivityPage(payload, page, limit));
	} catch (error) {
		return errorResponse(error);
	}
};
