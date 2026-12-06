import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { logoutRemote } from '$lib/server/fleedu';
import {
	clearSessionCookie,
	destroySession,
	sessionCookieSecure,
	sessionFromCookies
} from '$lib/server/session';

export const POST: RequestHandler = async ({ cookies, request }) => {
	const session = sessionFromCookies(cookies);
	if (session) {
		await logoutRemote(session);
		destroySession(session.id);
	}
	clearSessionCookie(cookies, sessionCookieSecure(request));
	return json({ ok: true });
};
