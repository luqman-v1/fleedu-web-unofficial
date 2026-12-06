import type { Cookies } from '@sveltejs/kit';
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { env } from '$env/dynamic/private';
import type { Tokens } from './fleedu';

export const SESSION_COOKIE = 'fl_sid';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
const MAX_AGE_MS = MAX_AGE_SECONDS * 1000;
const DB_PATH = env.SESSION_DB_PATH || 'data/sessions.sqlite';
const TOUCH_INTERVAL_MS = 60_000;
/**
 * Atribut `Secure` hanya diterima browser bila cookie datang lewat HTTPS.
 * SvelteKit memakai default `secure: true` untuk semua host selain localhost,
 * sehingga cookie ditolak saat aplikasi diakses lewat HTTP biasa, misalnya
 * melalui IP LAN. Flag ini dapat diatur operator:
 *
 * - `true`  selalu memakai `Secure`, wajib bila aplikasi hanya diakses via HTTPS.
 * - `false` tidak pernah memakai `Secure`, hanya untuk HTTP tanpa TLS.
 * - `auto`  mengikuti skema request: `Secure` hanya bila request datang melalui
 *   proxy HTTPS, jadi satu deployment bisa melayani HTTP LAN dan HTTPS tunnel.
 */
const COOKIE_SECURE = (env.COOKIE_SECURE ?? 'auto').toLowerCase();

export type Session = {
	id: string;
	tokens: Tokens;
	createdAt: number;
	lastSeen: number;
	/** Menyimpan token hasil rotasi refresh ke SQLite. */
	saveTokens?: (tokens: Tokens) => void;
};

type SessionRow = {
	id: string;
	access_token: string;
	refresh_token: string;
	created_at: number;
	last_seen: number;
};

type GlobalState = typeof globalThis & {
	__fleeduSessionsDb?: Database;
};

const SELECT_ROW =
	'SELECT id, access_token, refresh_token, created_at, last_seen FROM sessions WHERE id = ?';
const UPDATE_TOKENS =
	'UPDATE sessions SET access_token = ?, refresh_token = ?, last_seen = ? WHERE id = ?';
const TOUCH = 'UPDATE sessions SET last_seen = ? WHERE id = ?';
const DELETE = 'DELETE FROM sessions WHERE id = ?';

function openDatabase(): Database {
	const globalState = globalThis as GlobalState;
	if (globalState.__fleeduSessionsDb) return globalState.__fleeduSessionsDb;

	const file = resolve(DB_PATH);
	mkdirSync(dirname(file), { recursive: true });

	const db = new Database(file, { create: true });
	db.exec('PRAGMA journal_mode = WAL;');
	db.exec('PRAGMA busy_timeout = 5000;');
	db.exec(`
		CREATE TABLE IF NOT EXISTS sessions (
			id TEXT PRIMARY KEY,
			access_token TEXT NOT NULL,
			refresh_token TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			last_seen INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS sessions_last_seen ON sessions(last_seen);
	`);
	db.query('DELETE FROM sessions WHERE last_seen < ?').run(Date.now() - MAX_AGE_MS);

	globalState.__fleeduSessionsDb = db;
	return db;
}

function rowToSession(db: Database, row: SessionRow): Session {
	const session: Session = {
		id: row.id,
		tokens: { access: row.access_token, refresh: row.refresh_token },
		createdAt: row.created_at,
		lastSeen: row.last_seen
	};
	session.saveTokens = (tokens) => {
		db.query(UPDATE_TOKENS).run(tokens.access, tokens.refresh, Date.now(), row.id);
	};
	return session;
}

export function createSession(tokens: Tokens): Session {
	const db = openDatabase();
	const now = Date.now();
	const session: Session = {
		id: crypto.randomUUID(),
		tokens,
		createdAt: now,
		lastSeen: now
	};
	session.saveTokens = (next) => {
		db.query(UPDATE_TOKENS).run(next.access, next.refresh, Date.now(), session.id);
	};

	db.query('DELETE FROM sessions WHERE last_seen < ?').run(now - MAX_AGE_MS);
	db.query(
		'INSERT INTO sessions (id, access_token, refresh_token, created_at, last_seen) VALUES (?, ?, ?, ?, ?)'
	).run(session.id, tokens.access, tokens.refresh, now, now);

	return session;
}

export function findSession(id: string | undefined): Session | null {
	if (!id) return null;
	const db = openDatabase();

	// bun:sqlite mengembalikan any; bentuk baris dijamin oleh skema tabel di atas.
	const row = db.query(SELECT_ROW).get(id) as SessionRow | null;
	if (!row) return null;

	const now = Date.now();
	if (row.last_seen < now - MAX_AGE_MS) {
		db.query(DELETE).run(id);
		return null;
	}
	if (now - row.last_seen > TOUCH_INTERVAL_MS) {
		db.query(TOUCH).run(now, id);
	}

	return rowToSession(db, row);
}

export function destroySession(id: string | undefined) {
	if (!id) return;
	openDatabase().query(DELETE).run(id);
}

/**
 * Menentukan apakah cookie sesi perlu atribut `Secure`.
 *
 * `auto` hanya mempercayai header proxy, bukan `request.url`. adapter-node
 * menyusun URL dengan skema `https` sebagai bawaan sehingga `request.url`
 * selalu `https` walau lalu lintas HTTP biasa, dan itu membuat `Secure` ikut
 * terpasang pada koneksi HTTP langsung yang tidak punya header proxy.
 */
export function sessionCookieSecure(request: Request): boolean {
	if (COOKIE_SECURE === 'true') return true;
	if (COOKIE_SECURE === 'false') return false;

	const forwarded = request.headers.get('x-forwarded-proto');
	if (!forwarded) return false;

	return forwarded.split(',')[0].trim().toLowerCase() === 'https';
}

export function sessionFromCookies(cookies: Cookies): Session | null {
	return findSession(cookies.get(SESSION_COOKIE));
}

export function setSessionCookie(cookies: Cookies, session: Session, secure: boolean) {
	cookies.set(SESSION_COOKIE, session.id, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: MAX_AGE_SECONDS
	});
}

export function clearSessionCookie(cookies: Cookies, secure: boolean) {
	cookies.delete(SESSION_COOKIE, { path: '/', secure });
}
