import type { Activity, ActivityPage, ActivityType } from './types';

export type JsonObject = Record<string, unknown>;

/** Satu-satunya guard objek JSON di aplikasi ini. */
export function isRecord(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isActivity(value: unknown): value is Activity {
	if (!isRecord(value)) return false;
	return (
		typeof value.id === 'string' &&
		typeof value.title === 'string' &&
		typeof value.type === 'string' &&
		typeof value.description === 'string' &&
		typeof value.time === 'string' &&
		typeof value.teacher === 'string' &&
		Array.isArray(value.photos) &&
		value.photos.every((photo) => typeof photo === 'string') &&
		Array.isArray(value.videos) &&
		value.videos.every(
			(video) =>
				isRecord(video) && typeof video.url === 'string' && typeof video.poster === 'string'
		) &&
		Array.isArray(value.students) &&
		(value.commentCount === null || typeof value.commentCount === 'number')
	);
}

export function isActivityPage(value: unknown): value is ActivityPage {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.items) &&
		value.items.every(isActivity) &&
		typeof value.page === 'number' &&
		typeof value.hasMore === 'boolean' &&
		typeof value.total === 'number'
	);
}

export function isActivityTypeList(value: unknown): value is { types: ActivityType[] } {
	if (!isRecord(value) || !Array.isArray(value.types)) return false;
	return value.types.every(
		(entry) =>
			isRecord(entry) && typeof entry.id === 'string' && typeof entry.name === 'string'
	);
}

export function errorMessageOf(value: unknown, fallback: string): string {
	if (isRecord(value) && typeof value.error === 'string' && value.error.trim()) {
		return value.error.trim();
	}
	return fallback;
}
