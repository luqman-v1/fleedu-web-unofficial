import { isRecord, type JsonObject } from '$lib/guards';

export { isRecord };
export type { JsonObject };

export function record(value: unknown): JsonObject {
	return isRecord(value) ? value : {};
}

export function arrayOf(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

export function text(value: unknown): string {
	if (typeof value === 'string') return value.trim();
	if (typeof value === 'number' && Number.isFinite(value)) return String(value);
	return '';
}

export function pick(source: JsonObject, ...keys: string[]): unknown {
	for (const key of keys) {
		const value = source[key];
		if (value !== undefined && value !== null && value !== '') return value;
	}
	return undefined;
}

export function firstText(value: unknown): string {
	const direct = text(value);
	if (direct) return direct;
	if (Array.isArray(value)) {
		for (const entry of value) {
			const found = firstText(entry);
			if (found) return found;
		}
	}
	if (isRecord(value)) {
		for (const entry of Object.values(value)) {
			const found = firstText(entry);
			if (found) return found;
		}
	}
	return '';
}

export function toNumber(value: unknown): number | null {
	const parsed =
		typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
	return Number.isFinite(parsed) ? parsed : null;
}
