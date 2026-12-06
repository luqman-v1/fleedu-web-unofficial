import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { api, AuthError } from '$lib/server/fleedu';
import {
	normalizeActivityPage,
	normalizeActivityTypes,
	normalizeProfile
} from '$lib/server/normalize';
import {
	clearSessionCookie,
	destroySession,
	sessionCookieSecure,
	sessionFromCookies
} from '$lib/server/session';

export const load: PageServerLoad = async ({ cookies, request }) => {
	const session = sessionFromCookies(cookies);
	if (!session) throw redirect(303, '/login');

	try {
		const profilePayload = await api('/parents/profile/info', {}, session);
		const profile = normalizeProfile(profilePayload);
		const studentId = profile.students[0]?.id;

		const [activityPayload, typePayload] = await Promise.all([
			api(
				'/parents/v2/activity/list',
				{
					query: {
						page: 1,
						limit: 10,
						sort_by: 'created_time',
						sort_type: 'DESC',
						...(studentId ? { student_id: studentId } : {})
					}
				},
				session
			),
			api('/parents/dropdown/activity/type/list', {}, session)
		]);

		return {
			profile,
			initial: normalizeActivityPage(activityPayload, 1, 10),
			types: normalizeActivityTypes(typePayload)
		};
	} catch (error) {
		if (error instanceof AuthError) {
			destroySession(session.id);
			clearSessionCookie(cookies, sessionCookieSecure(request));
			throw redirect(303, '/login');
		}
		throw error;
	}
};
