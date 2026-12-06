import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';
import { sessionsDb } from './session';

/**
 * Mode akses aplikasi.
 *
 * - `owner` hanya satu orang memakai aplikasi ini lewat kunci owner.
 * - `otp`  orang tua login dengan nomor HP dan OTP seperti biasa.
 */
export type AccessMode = 'owner' | 'otp';

export function accessMode(): AccessMode {
	return (env.ACCESS_MODE ?? 'otp').toLowerCase() === 'owner' ? 'owner' : 'otp';
}

/** Kunci owner. Tanpa nilai ini, mode `owner` tidak bisa diaktifkan. */
export function ownerKey(): string {
	return (env.OWNER_KEY ?? '').trim();
}

export function ownerEnabled(): boolean {
	return accessMode() === 'owner' && ownerKey().length >= 16;
}

function hashKey(value: string): string {
	return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Perbandingan waktu-tetap agar kunci tidak bisa ditebak lewat timing. */
export function ownerKeyMatches(candidate: string): boolean {
	const expected = ownerKey();
	if (!expected || !candidate) return false;

	const a = Buffer.from(createHash('sha256').update(candidate, 'utf8').digest('hex'), 'hex');
	const b = Buffer.from(createHash('sha256').update(expected, 'utf8').digest('hex'), 'hex');
	return a.length === b.length && timingSafeEqual(a, b);
}

const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const LOCK_MS = 15 * 60 * 1000;

export type AttemptState = {
	fails: number;
	lockedUntil: number;
};

/** Mengembalikan status attempt saat ini untuk satu subjek. */
export function attemptStatus(scope: string, subject: string): AttemptState {
	const db = sessionsDb();
	const row = db
		.query('SELECT fails, first_at, locked_until FROM attempts WHERE scope = ? AND subject = ?')
		.get(scope, subject) as { fails: number; first_at: number; locked_until: number } | null;
	if (!row) return { fails: 0, lockedUntil: 0 };

	const now = Date.now();
	if (row.locked_until > 0 && row.locked_until <= now) {
		db.query('DELETE FROM attempts WHERE scope = ? AND subject = ?').run(scope, subject);
		return { fails: 0, lockedUntil: 0 };
	}

	// Attempt lama di luar jendela tidak lagi menghitung.
	if (row.locked_until === 0 && now - row.first_at > ATTEMPT_WINDOW_MS) {
		db.query('DELETE FROM attempts WHERE scope = ? AND subject = ?').run(scope, subject);
		return { fails: 0, lockedUntil: 0 };
	}

	return { fails: row.fails, lockedUntil: row.locked_until };
}

/** Catat kegagalan attempt. Mengembalikan true bila subjek kini terkunci. */
export function recordFailure(scope: string, subject: string): boolean {
	const db = sessionsDb();
	const now = Date.now();
	const current = attemptStatus(scope, subject);

	const fails = current.fails + 1;
	const lockedUntil = fails >= MAX_ATTEMPTS ? now + LOCK_MS : current.lockedUntil;

	db.query(
		`INSERT INTO attempts (scope, subject, fails, first_at, locked_until) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT(scope, subject) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until`
	).run(scope, subject, fails, now, lockedUntil);

	return lockedUntil > now;
}

/** Hapus riwayat attempt setelah login berhasil. */
export function clearFailures(scope: string, subject: string) {
	sessionsDb()
		.query('DELETE FROM attempts WHERE scope = ? AND subject = ?')
		.run(scope, subject);
}

/** Sisa milidetik penguncian, 0 bila tidak terkunci. */
export function lockRemainingMs(scope: string, subject: string): number {
	const { lockedUntil } = attemptStatus(scope, subject);
	return Math.max(0, lockedUntil - Date.now());
}

/* ------------------------------------------------------------------ */
/* Izin sementara                                                     */
/* ------------------------------------------------------------------ */

/**
 * Izin sementara yang diberikan setelah kunci owner diterima. Cookie-nya
 * berumur pendek supaya tidak ada akses jangka panjang tanpa kunci.
 */
export function createOwnerGate(): string {
	const db = sessionsDb();
	const id = randomBytes(24).toString('base64url');
	const now = Date.now();

	db.query('DELETE FROM owner_gates WHERE expires_at <= ?').run(now);
	db.query('INSERT INTO owner_gates (id, created_at, expires_at) VALUES (?, ?, ?)').run(
		id,
		now,
		now + 15 * 60 * 1000
	);
	return id;
}

export function ownerGateValid(id: string | undefined): boolean {
	if (!id) return false;
	const db = sessionsDb();
	const row = db
		.query('SELECT expires_at FROM owner_gates WHERE id = ?')
		.get(id) as { expires_at: number } | null;
	if (!row) return false;
	if (row.expires_at <= Date.now()) {
		db.query('DELETE FROM owner_gates WHERE id = ?').run(id);
		return false;
	}
	return true;
}

/* ------------------------------------------------------------------ */
/* Tautan berbagi                                                     */
/* ------------------------------------------------------------------ */

export type ShareLink = {
	token: string;
	label: string;
	origin: string;
	createdAt: number;
	expiresAt: number;
	maxUses: number;
	uses: number;
};

type ShareRow = {
	token: string;
	session_id: string;
	label: string;
	origin: string;
	created_at: number;
	expires_at: number;
	max_uses: number;
	uses: number;
};

export type ShareOptions = {
	label?: string;
	origin?: string;
	days?: number;
	maxUses?: number;
};

export function createShareLink(
	sessionId: string,
	options: ShareOptions = {}
): ShareLink {
	const db = sessionsDb();
	const token = randomBytes(24).toString('base64url');
	const now = Date.now();
	const days = Math.min(Math.max(options.days ?? 30, 1), 365);
	const maxUses = Math.min(Math.max(options.maxUses ?? 0, 0), 1000);

	db.query(
		'INSERT INTO share_links (token, session_id, label, origin, created_at, expires_at, max_uses, uses) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
	).run(
		token,
		sessionId,
		(options.label ?? '').slice(0, 80),
		(options.origin ?? '').slice(0, 200),
		now,
		now + days * 24 * 60 * 60 * 1000,
		maxUses
	);

	return {
		token,
		label: options.label ?? '',
		origin: options.origin ?? '',
		createdAt: now,
		expiresAt: now + days * 24 * 60 * 60 * 1000,
		maxUses,
		uses: 0
	};
}

export function listShareLinks(sessionId: string): ShareLink[] {
	const db = sessionsDb();
	const rows = db
		.query(
			'SELECT token, session_id, label, origin, created_at, expires_at, max_uses, uses FROM share_links WHERE session_id = ? ORDER BY created_at DESC'
		)
		.all(sessionId) as ShareRow[];

	return rows.map((row) => ({
		token: row.token,
		label: row.label,
		origin: row.origin,
		createdAt: row.created_at,
		expiresAt: row.expires_at,
		maxUses: row.max_uses,
		uses: row.uses
	}));
}

/**
 * Menukar token tautan dengan id sesi. Mengembalikan null bila token tidak
 * dikenal, sudah kedaluwarsa, atau sudah habis masa pakainya.
 */
export function redeemShareLink(token: string): string | null {
	const db = sessionsDb();
	const now = Date.now();
	const row = db
		.query(
			'SELECT token, session_id, expires_at, max_uses, uses FROM share_links WHERE token = ?'
		)
		.get(token) as
		| { token: string; session_id: string; expires_at: number; max_uses: number; uses: number }
		| null;

	if (!row) return null;

	if (row.expires_at <= now) {
		db.query('DELETE FROM share_links WHERE token = ?').run(token);
		return null;
	}
	if (row.max_uses > 0 && row.uses >= row.max_uses) {
		db.query('DELETE FROM share_links WHERE token = ?').run(token);
		return null;
	}

	db.query('UPDATE share_links SET uses = uses + 1 WHERE token = ?').run(token);
	return row.session_id;
}

export function deleteShareLink(token: string, sessionId: string): boolean {
	const db = sessionsDb();
	const result = db
		.query('DELETE FROM share_links WHERE token = ? AND session_id = ?')
		.run(token, sessionId);
	return result.changes > 0;
}
