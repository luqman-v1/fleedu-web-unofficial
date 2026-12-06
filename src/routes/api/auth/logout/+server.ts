import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { logoutRemote } from '$lib/server/fleedu';
import {
	clearSessionCookie,
	destroySession,
	sessionFromCookies
} from '$lib/server/session';

export const POST: RequestHandler = async ({ cookies }) => {
	const session = sessionFromCookies(cookies);
	if (session) {
		await logoutRemote(session);
		destroySession(session.id);
	}
	clearSessionCookie(cookies);
	return json({ ok: true });
};
