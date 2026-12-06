import type {
	Activity,
	ActivityPage,
	ActivityType,
	ActivityVideo,
	Profile,
	Student
} from '$lib/types';
import {
	arrayOf,
	isRecord,
	pick,
	record,
	text,
	toNumber,
	type JsonObject
} from './json';

function unwrap(json: unknown): JsonObject {
	const root = record(json);
	return isRecord(root.data) ? root.data : root;
}

export function normalizeProfile(json: unknown): Profile {
	const data = unwrap(json);
	const profile = record(data.profile);
	const parent = record(data.parent);

	const students: Student[] = arrayOf(data.students)
		.map((raw): Student => {
			const item = record(raw);
			return {
				id: text(pick(item, 'student_id', 'id')),
				name: text(pick(item, 'student_name', 'name')) || 'Anak',
				nickname: text(pick(item, 'student_nickname', 'nickname')),
				photo: text(
					pick(item, 'student_photo_small', 'student_photo', 'photo', 'avatar')
				)
			};
		})
		.filter((student) => student.id);

	return {
		parentName: text(
			pick(data, 'parent_name', 'name', 'full_name') ??
				pick(profile, 'name') ??
				pick(parent, 'name')
		),
		phone: text(pick(data, 'phone_number', 'phone')),
		accessLevel: text(pick(data, 'user_access_level', 'access_level')),
		students
	};
}

function pushPhoto(target: string[], value: string) {
	if (value && !target.includes(value)) target.push(value);
}

function addMedia(
	file: JsonObject,
	fallbackType: string,
	photos: string[],
	videos: ActivityVideo[]
) {
	const type = text(pick(file, 'file_type', 'type')).toLowerCase();
	const url = text(pick(file, 'file_url', 'url', 'path'));
	const preview = text(
		pick(file, 'preview_url', 'thumbnail_url', 'thumbnail', 'meta_image_url', 'image')
	);
	const isVideo =
		type.includes('video') ||
		/\.(?:mp4|mov|m4v|webm|avi|mkv)(?:$|\?)/i.test(url) ||
		fallbackType.includes('video');

	if (isVideo) {
		if (url && !videos.some((video) => video.url === url)) {
			videos.push({ url, poster: preview });
		}
		return;
	}

	pushPhoto(photos, preview || url);
}

function collectMedia(item: JsonObject): { photos: string[]; videos: ActivityVideo[] } {
	const photos: string[] = [];
	const videos: ActivityVideo[] = [];
	const contentType = text(pick(item, 'content_type')).toLowerCase();

	// Bentuk asli API: contents adalah array objek file.
	for (const raw of arrayOf(item.contents)) {
		addMedia(record(raw), contentType, photos, videos);
	}

	// Bentuk lain yang mungkin: contents berisi files/media.
	const contents = record(item.contents);
	for (const key of ['files', 'photos', 'media', 'attachments', 'videos']) {
		const fallback = key === 'videos' ? 'video' : contentType;
		for (const raw of arrayOf(contents[key])) {
			addMedia(record(raw), fallback, photos, videos);
		}
	}

	// Fallback lama untuk bentuk respons lain.
	for (const raw of arrayOf(item.files)) {
		addMedia(record(raw), contentType, photos, videos);
	}

	for (const group of [item.photos, item.media, item.thumbnails]) {
		for (const raw of arrayOf(group)) {
			if (typeof raw === 'string') {
				pushPhoto(photos, raw.trim());
				continue;
			}
			addMedia(record(raw), contentType, photos, videos);
		}
	}

	pushPhoto(photos, text(pick(item, 'photo_url', 'image')));

	return { photos: photos.slice(0, 6), videos: videos.slice(0, 3) };
}

export function normalizeActivity(raw: unknown): Activity {
	const item = record(raw);
	const activityType = record(item.activity_type);
	const contents = record(item.contents);
	const comments = record(item.comments);
	const comment = record(item.comment);

	const type = text(
		pick(item, 'display_type_name', 'type_name', 'activity_type_name') ??
			pick(activityType, 'display_type_name', 'name')
	);
	const title = text(pick(item, 'activity_name', 'title', 'name')) || type || 'Aktivitas';
	const media = collectMedia(item);

	const students: Student[] = arrayOf(item.students)
		.map((rawStudent): Student => {
			const entry = record(rawStudent);
			return {
				id: text(pick(entry, 'student_id', 'id')),
				name:
					text(pick(entry, 'student_name', 'name')) ||
					text(pick(entry, 'student_nickname', 'nickname')) ||
					'Anak',
				nickname: text(pick(entry, 'student_nickname', 'nickname')),
				photo: text(
					pick(entry, 'student_photo_small', 'student_photo', 'photo', 'avatar')
				)
			};
		})
		.filter((student) => student.name);
	const createdDate = text(pick(item, 'created_date'));
	const createdClock = text(pick(item, 'created_time'));
	const createdStamp = createdDate && createdClock ? `${createdDate} ${createdClock}` : '';

	return {
		id: text(pick(item, 'id', 'activity_id', 'uuid')),
		title,
		type,
		description: text(
			pick(item, 'description', 'content', 'notes') ?? pick(contents, 'description')
		),
		time:
			text(pick(item, 'activity_time')) ||
			createdStamp ||
			text(pick(item, 'created_date_time', 'created_at', 'time', 'updated_time')),
		teacher: text(
			pick(item, 'teacher_name', 'created_by_name', 'created_by', 'staff_name', 'pic_name') ??
				pick(record(item.teacher), 'name')
		),
		program: text(pick(item, 'program_name', 'program')),
		room: text(pick(item, 'room_name', 'room')),
		photos: media.photos,
		videos: media.videos,
		students: students.map((student) => ({
			id: student.id,
			name: student.nickname || student.name,
			photo: student.photo
		})),
		commentCount: toNumber(
			pick(item, 'comment_count', 'total_comment', 'comments_count') ??
				pick(comments, 'count') ??
				pick(comment, 'count')
		)
	};
}

export function normalizeActivityPage(json: unknown, fallbackPage = 1, limit = 10): ActivityPage {
	const data = unwrap(json);
	const primary = arrayOf(data.list);
	const rawList = primary.length ? primary : arrayOf(data.activities);

	const items = rawList.map(normalizeActivity).filter((item) => item.id || item.title);
	const page = toNumber(data.page) ?? fallbackPage;
	const total = toNumber(pick(data, 'total', 'total_count', 'count')) ?? 0;

	let hasMore: boolean;
	if (typeof data.has_next === 'boolean') hasMore = data.has_next;
	else if (typeof data.has_more === 'boolean') hasMore = data.has_more;
	else if (total > 0) hasMore = page * limit < total;
	else hasMore = items.length >= limit;

	return { items, page, hasMore, total };
}

export function normalizeActivityTypes(json: unknown): ActivityType[] {
	const data = unwrap(json);
	const primary = arrayOf(data.list);
	const rawList = primary.length ? primary : arrayOf(data.types);

	const seen = new Set<string>();
	const result: ActivityType[] = [];

	for (const raw of rawList) {
		const item = record(raw);
		const id = text(pick(item, 'id', 'activity_type_id', 'type_id'));
		const name = text(pick(item, 'display_type_name', 'type_name', 'name'));
		if (!id || !name || seen.has(id)) continue;
		seen.add(id);
		result.push({ id, name });
	}

	result.sort((a, b) => a.name.localeCompare(b.name, 'id'));
	return result;
}
