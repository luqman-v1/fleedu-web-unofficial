import { redirect, type Handle } from '@sveltejs/kit';
import { ownerGateFromCookies, sessionFromCookies } from '$lib/server/session';
import { accessMode, ownerEnabled, ownerGateValid } from '$lib/server/owner';

/**
 * Jalur yang tidak butuh akses owner.
 *
 * `/owner` terbuka karena halaman itu untuk meminta akses. `/s/*` terbuka
 * karena token di tautan sudah diuji server, dan url itu menerbitkan cookie
 * sesi sebelum middleware berjalan lagi.
 */
const PUBLIC_PATHS: Record<string, true> = {
	'/owner': true,
	'/api/owner/login': true
};

function isPublic(pathname: string): boolean {
	if (PUBLIC_PATHS[pathname]) return true;
	if (pathname.startsWith('/s/')) return true;
	return pathname.startsWith('/favicon') || pathname.startsWith('/_app/');
}

function unauthorizedApi(message: string): Response {
	return new Response(JSON.stringify({ error: message }), {
		status: 401,
		headers: { 'content-type': 'application/json' }
	});
}

/**
 * Gate akses owner.
 *
 * Pada mode `owner`, aplikasi hanya terbuka untuk satu orang. Tiga lapis, dan
 * urutannya penting:
 *
 * 1. `fl_gate`  izin sementara berumur pendek, terbit setelah kunci owner
 *    diterima. Ia yang mengizinkan permintaan dan verifikasi OTP, sehingga
 *    nomor HP hanya terkirim ke server yang sudah dikenali sebagai pemilik.
 * 2. `fl_sid`   sesi Fleedu dengan jenis `owner`. Inilah bukti akses jangka
 *    panjang, dan tautan berbagi menerbitkan sesi yang sama, jadi satu login
 *    berlaku untuk local, LAN, dan tunnel.
 * 3. Halaman dan API aplikasi butuh sesi `owner`. Sesi OTP biasa ditolak.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;

	if (accessMode() !== 'owner' || !ownerEnabled() || isPublic(pathname)) {
		return resolve(event);
	}

	const session = sessionFromCookies(event.cookies);
	const hasOwnerSession = Boolean(session && session.kind === 'owner');

	if (!hasOwnerSession) {
		// Endpoint owner hanya boleh dipakai dengan izin sementara, karena di
		// titik ini belum ada sesi owner yang bisa diverifikasi.
		if (pathname.startsWith('/api/owner/')) {
			if (ownerGateValid(ownerGateFromCookies(event.cookies))) {
				return resolve(event);
			}
			return unauthorizedApi('Akses ditolak.');
		}

		if (pathname.startsWith('/api/')) {
			return unauthorizedApi('Akses ditolak.');
		}
		throw redirect(303, '/owner');
	}

	return resolve(event);
};
