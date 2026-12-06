export type Student = { id: string; name: string; nickname: string; photo: string };

export type Profile = {
	parentName: string;
	phone: string;
	accessLevel: string;
	students: Student[];
};

export type ActivityStudent = { id: string; name: string; photo: string };

export type ActivityVideo = { url: string; poster: string };

export type Activity = {
	id: string;
	title: string;
	type: string;
	description: string;
	time: string;
	teacher: string;
	program: string;
	room: string;
	photos: string[];
	videos: ActivityVideo[];
	students: ActivityStudent[];
	commentCount: number | null;
};

export type ActivityPage = {
	items: Activity[];
	page: number;
	hasMore: boolean;
	total: number;
};

export type ActivityType = { id: string; name: string };
