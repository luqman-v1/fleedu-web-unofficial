import { json } from '@sveltejs/kit';
import { ApiError, AuthError } from './fleedu';

export function errorResponse(error: unknown): Response {
	if (error instanceof AuthError) {
		return json({ error: error.message, code: 'AUTH' }, { status: 401 });
	}
	if (error instanceof ApiError) {
		const status = error.status >= 400 && error.status <= 599 ? error.status : 502;
		return json({ error: error.message, code: error.code ?? null }, { status });
	}
	console.error('[fleedu-web] unexpected error', error);
	return json({ error: 'Terjadi kesalahan. Coba lagi.' }, { status: 500 });
}
