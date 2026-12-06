import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { accessMode, ownerEnabled, listShareLinks } from '$lib/server/owner';
import { findOwnerSession, sessionFromCookies } from '$lib/server/session';

export const load: PageServerLoad = async ({ cookies }) => {
	if (accessMode() !== 'owner') {
		throw redirect(303, '/login');
	}

	if (!ownerEnabled()) {
		return { configured: false, unlocked: false, shareLinks: [] };
	}

	const session = sessionFromCookies(cookies);
	const owner = session?.kind === 'owner' ? session : findOwnerSession();

	return {
		configured: true,
		unlocked: Boolean(owner),
		shareLinks: owner ? listShareLinks(owner.id) : []
	};
};
