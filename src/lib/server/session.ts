import type { Cookies } from '@sveltejs/kit';
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { env } from '$env/dynamic/private';
import type { Tokens } from './fleedu';

export const SESSION_COOKIE = 'fl_sid';
export const OWNER_GATE_COOKIE = 'fl_gate';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
const MAX_AGE_MS = MAX_AGE_SECONDS * 1000;
const DB_PATH = env.SESSION_DB_PATH || 'data/sessions.sqlite';
const TOUCH_INTERVAL_MS = 60_000;

function envDays(name: string, fallback: number): number {
	const parsed = Number(env[name]);
	return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}

/** Masa berlaku sesi owner, digeser setiap kali dipakai. */
export const OWNER_SESSION_DAYS = envDays('OWNER_SESSION_DAYS', 365);
/** Jeda idle maksimum sesi owner sebelum dianggap expired. */
export const OWNER_IDLE_DAYS = envDays('OWNER_IDLE_DAYS', 30);
/** Masa berlaku izin sementara setelah kunci owner diterima. */
export const OWNER_GATE_TTL_MS = 15 * 60 * 1000;

const OWNER_SESSION_MS = OWNER_SESSION_DAYS * DAY_MS;
const OWNER_IDLE_MS = OWNER_IDLE_DAYS * DAY_MS;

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

export type SessionKind = 'otp' | 'owner';

export type Session = {
	id: string;
	tokens: Tokens;
	createdAt: number;
	lastSeen: number;
	/** Batas waktu mutlak sesi, dalam milidetik epoch. */
	expiresAt: number;
	kind: SessionKind;
	/** Menyimpan token hasil rotasi refresh ke SQLite. */
	saveTokens?: (tokens: Tokens) => void;
};

type SessionRow = {
	id: string;
	access_token: string;
	refresh_token: string;
	created_at: number;
	last_seen: number;
	expires_at: number;
	kind: SessionKind;
};

type GlobalState = typeof globalThis & {
	__fleeduSessionsDb?: Database;
};

const SELECT_ROW =
	'SELECT id, access_token, refresh_token, created_at, last_seen, expires_at, kind FROM sessions WHERE id = ?';
const UPDATE_TOKENS =
	'UPDATE sessions SET access_token = ?, refresh_token = ?, last_seen = ? WHERE id = ?';
const TOUCH = 'UPDATE sessions SET last_seen = ? WHERE id = ?';
const RENEW = 'UPDATE sessions SET last_seen = ?, expires_at = ? WHERE id = ?';
const DELETE = 'DELETE FROM sessions WHERE id = ?';
const DELETE_EXPIRED = 'DELETE FROM sessions WHERE expires_at > 0 AND expires_at <= ?';

function columnNames(db: Database, table: string): string[] {
	const rows = db.query(`PRAGMA table_info(${table})`).all() as { name: string }[];
	return rows.map((row) => row.name);
}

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
			last_seen INTEGER NOT NULL,
			expires_at INTEGER NOT NULL DEFAULT 0,
			kind TEXT NOT NULL DEFAULT 'otp'
		);
		CREATE INDEX IF NOT EXISTS sessions_last_seen ON sessions(last_seen);
		CREATE TABLE IF NOT EXISTS owner_gates (
			id TEXT PRIMARY KEY,
			created_at INTEGER NOT NULL,
			expires_at INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS share_links (
			token TEXT PRIMARY KEY,
			session_id TEXT NOT NULL,
			label TEXT NOT NULL DEFAULT '',
			origin TEXT NOT NULL DEFAULT '',
			created_at INTEGER NOT NULL,
			expires_at INTEGER NOT NULL,
			max_uses INTEGER NOT NULL DEFAULT 0,
			uses INTEGER NOT NULL DEFAULT 0
		);
		CREATE TABLE IF NOT EXISTS attempts (
			scope TEXT NOT NULL,
			subject TEXT NOT NULL,
			fails INTEGER NOT NULL,
			first_at INTEGER NOT NULL,
			locked_until INTEGER NOT NULL,
			PRIMARY KEY (scope, subject)
		);
	`);

	// Migrasi database yang dibuat sebelum kolom expires_at dan kind ada.
	const columns = columnNames(db, 'sessions');
	if (!columns.includes('expires_at')) {
		db.exec('ALTER TABLE sessions ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0');
	}
	if (!columns.includes('kind')) {
		db.exec("ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'otp'");
	}

	const now = Date.now();
	// Sesi lama tidak punya batas mutlak. Beri masa berlaku longgar agar
	// pengguna yang sudah login tidak suddenly diminta login lagi.
	db.query('UPDATE sessions SET expires_at = ? WHERE expires_at <= 0').run(now + 30 * DAY_MS);
	db.query(DELETE_EXPIRED).run(now);
	db.query('DELETE FROM sessions WHERE last_seen < ?').run(now - MAX_AGE_MS);

	globalState.__fleeduSessionsDb = db;
	return db;
}

/** Akses database sesi untuk modul server lain. */
export function sessionsDb(): Database {
	return openDatabase();
}

function rowToSession(db: Database, row: SessionRow): Session {
	const session: Session = {
		id: row.id,
		tokens: { access: row.access_token, refresh: row.refresh_token },
		createdAt: row.created_at,
		lastSeen: row.last_seen,
		expiresAt: row.expires_at,
		kind: row.kind
	};
	session.saveTokens = (tokens) => {
		db.query(UPDATE_TOKENS).run(tokens.access, tokens.refresh, Date.now(), row.id);
	};
	return session;
}

export function createSession(tokens: Tokens, kind: SessionKind = 'otp'): Session {
	const db = openDatabase();
	const now = Date.now();
	const expiresAt = now + (kind === 'owner' ? OWNER_SESSION_MS : MAX_AGE_MS);
	const session: Session = {
		id: crypto.randomUUID(),
		tokens,
		createdAt: now,
		lastSeen: now,
		expiresAt,
		kind
	};
	session.saveTokens = (next) => {
		db.query(UPDATE_TOKENS).run(next.access, next.refresh, Date.now(), session.id);
	};

	db.query('DELETE FROM sessions WHERE last_seen < ?').run(now - MAX_AGE_MS);
	db.query(
		'INSERT INTO sessions (id, access_token, refresh_token, created_at, last_seen, expires_at, kind) VALUES (?, ?, ?, ?, ?, ?, ?)'
	).run(session.id, tokens.access, tokens.refresh, now, now, expiresAt, kind);

	return session;
}

/** Sesi owner yang paling baru, kalau masih hidup. */
export function findOwnerSession(): Session | null {
	const db = openDatabase();
	const row = db.query(
		"SELECT id FROM sessions WHERE kind = 'owner' ORDER BY last_seen DESC LIMIT 1"
	).get() as { id: string } | null;
	if (!row) return null;
	return findSession(row.id);
}

/**
 * Memakai sesi owner yang sudah ada bila masih hidup, sehingga tautan berbagi
 * yang sebelumnya dibuat tetap menunjuk ke sesi yang sama. Token diperbarui
 * dengan hasil login baru.
 */
export function findOrCreateOwnerSession(tokens: Tokens): Session {
	const existing = findOwnerSession();
	const db = openDatabase();
	const now = Date.now();

	if (existing) {
		db.query('UPDATE sessions SET access_token = ?, refresh_token = ?, last_seen = ?, expires_at = ? WHERE id = ?').run(
			tokens.access,
			tokens.refresh,
			now,
			now + OWNER_SESSION_MS,
			existing.id
		);
		const row = db.query(SELECT_ROW).get(existing.id) as SessionRow;
		return rowToSession(db, row);
	}

	return createSession(tokens, 'owner');
}

export function findSession(id: string | undefined): Session | null {
	if (!id) return null;
	const db = openDatabase();

	// bun:sqlite mengembalikan any; bentuk baris dijamin oleh skema tabel di atas.
	const row = db.query(SELECT_ROW).get(id) as SessionRow | null;
	if (!row) return null;

	const now = Date.now();
	if (row.expires_at > 0 && row.expires_at <= now) {
		db.query(DELETE).run(id);
		return null;
	}

	const idleLimit = row.kind === 'owner' ? OWNER_IDLE_MS : MAX_AGE_MS;
	if (now - row.last_seen > idleLimit) {
		db.query(DELETE).run(id);
		return null;
	}

	if (now - row.last_seen > TOUCH_INTERVAL_MS) {
		if (row.kind === 'owner') {
			const nextExpiry = now + OWNER_SESSION_MS;
			db.query(RENEW).run(now, nextExpiry, id);
			row.last_seen = now;
			row.expires_at = nextExpiry;
		} else {
			db.query(TOUCH).run(now, id);
			row.last_seen = now;
		}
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
	// Sesi owner bertahan jauh lebih lama daripada sesi OTP, jadi cookie-nya
	// juga harus bertahan. Kalau cookie lebih pendek dari sesinya, pengguna
	// akan diminta login ulang padahal sesinya masih valid.
	const maxAge =
		session.kind === 'owner'
			? OWNER_SESSION_DAYS * 24 * 60 * 60
			: MAX_AGE_SECONDS;

	cookies.set(SESSION_COOKIE, session.id, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge
	});
}

export function clearSessionCookie(cookies: Cookies, secure: boolean) {
	cookies.delete(SESSION_COOKIE, { path: '/', secure });
}

/** Cookie izin sementara, hanya berlaku di server dan berumur pendek. */
export function setOwnerGateCookie(cookies: Cookies, gateId: string, secure: boolean) {
	cookies.set(OWNER_GATE_COOKIE, gateId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: Math.floor(OWNER_GATE_TTL_MS / 1000)
	});
}

export function clearOwnerGateCookie(cookies: Cookies, secure: boolean) {
	cookies.delete(OWNER_GATE_COOKIE, { path: '/', secure });
}

export function ownerGateFromCookies(cookies: Cookies): string | undefined {
	return cookies.get(OWNER_GATE_COOKIE);
}
