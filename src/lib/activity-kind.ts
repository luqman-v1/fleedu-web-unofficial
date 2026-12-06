export type ActivityKind = 'food' | 'image' | 'video' | 'nap' | 'other';
export type ActivityIcon = 'restaurant' | 'image' | 'videocam' | 'bedtime' | 'activity';

export function activityKind(name: string): ActivityKind {
	const value = name.toLowerCase();
	if (value.includes('food')) return 'food';
	if (value.includes('image') || value.includes('foto')) return 'image';
	if (value.includes('video')) return 'video';
	if (value.includes('nap') || value.includes('tidur')) return 'nap';
	return 'other';
}

export function activityIcon(kind: ActivityKind): ActivityIcon {
	if (kind === 'food') return 'restaurant';
	if (kind === 'image') return 'image';
	if (kind === 'video') return 'videocam';
	if (kind === 'nap') return 'bedtime';
	return 'activity';
}

export function iconForActivityName(name: string): ActivityIcon {
	return activityIcon(activityKind(name));
}
