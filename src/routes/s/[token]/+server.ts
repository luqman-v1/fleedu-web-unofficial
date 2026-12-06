import { redirect, type RequestHandler } from '@sveltejs/kit';
import { redeemShareLink } from '$lib/server/owner';
import { findSession, sessionCookieSecure, setSessionCookie } from '$lib/server/session';

/**
 * Menukar tautan berbagi dengan sesi owner.
 *
 * Token di tautan sudah terdaftar di server, jadi url ini bukti akses yang
 * cukup. Setelah ditukar, cookie sesi diterbitkan supaya pengunjung bisa
 * memakai aplikasi tanpa login lagi.
 */
export const GET: RequestHandler = async ({ params, cookies, request }) => {
	const token = String(params.token ?? '').trim();
	const sessionId = token ? redeemShareLink(token) : null;

	if (!sessionId) {
		throw redirect(303, '/owner?galat=tautan');
	}

	const session = findSession(sessionId);
	if (!session) {
		throw redirect(303, '/owner?galat=sesi');
	}

	setSessionCookie(cookies, session, sessionCookieSecure(request));
	throw redirect(303, '/');
};
