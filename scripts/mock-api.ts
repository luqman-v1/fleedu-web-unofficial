const PORT = 4999;
let refreshCount = 0;
let activityRequestCount = 0;

const students = [
	{
		student_id: 1,
		student_name: 'Alya Putri',
		student_nickname: 'Alya',
		student_photo_small: `http://127.0.0.1:${PORT}/img/alya.svg`
	},
	{
		student_id: 2,
		student_name: 'Bima Pratama',
		student_nickname: 'Bima',
		student_photo_small: ''
	}
];

const activities = [
	{
		id: 101,
		activity_name: 'Melukis dengan cat air',
		display_type_name: 'Art',
		description: 'Hari ini Alya melukis pemandangan pantai. Ia sangat sabar mencampur warna.',
		activity_time: '2026-12-05 09:15:00',
		files: [
			{
				file_url: `http://127.0.0.1:${PORT}/img/art-1.svg`,
				preview_url: `http://127.0.0.1:${PORT}/img/art-1.svg`,
				file_type: 'image'
			}
		],
		students: [{ student_id: 1, student_name: 'Alya Putri', student_nickname: 'Alya' }],
		teacher_name: 'Bu Rina',
		comment_count: 2
	},
	{
		id: 102,
		activity_name: 'Bermain di taman',
		display_type_name: 'Outdoor',
		description: 'Anak-anak bermain lempar bola dan berlari di taman sekolah.',
		created_time: '2026-12-04 15:30:00',
		students: [{ student_id: 2, student_name: 'Bima Pratama', student_nickname: 'Bima' }],
		teacher_name: 'Pak Adi'
	},
	{
		id: 103,
		activity_name: 'Membaca buku cerita',
		display_type_name: 'Literacy',
		description: 'Kegiatan membaca bersama sebelum tidur siang.',
		activity_time: '2026-12-03 11:00:00',
		files: [
			{
				file_url: `http://127.0.0.1:${PORT}/img/book-1.svg`,
				preview_url: `http://127.0.0.1:${PORT}/img/book-1.svg`,
				file_type: 'image'
			},
			{
				file_url: `http://127.0.0.1:${PORT}/img/book-2.svg`,
				preview_url: `http://127.0.0.1:${PORT}/img/book-2.svg`,
				file_type: 'image'
			}
		],
		students: [
			{ student_id: 1, student_name: 'Alya Putri', student_nickname: 'Alya' },
			{ student_id: 2, student_name: 'Bima Pratama', student_nickname: 'Bima' }
		],
		teacher_name: 'Bu Sinta',
		comment_count: 0
	}
];

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

function svg(color: string, label: string): Response {
	const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
	<rect width="800" height="600" fill="${color}"/>
	<circle cx="640" cy="120" r="70" fill="rgba(255,255,255,.35)"/>
	<path d="M0 470 Q200 380 400 460 T800 430 V600 H0 Z" fill="rgba(255,255,255,.25)"/>
	<text x="60" y="120" font-family="system-ui" font-size="44" font-weight="700" fill="#ffffff">${label}</text>
	</svg>`;
	return new Response(markup, {
		headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=60' }
	});
}

const server = Bun.serve({
	port: PORT,
	async fetch(request) {
		const url = new URL(request.url);
		const path = url.pathname;
		const auth = request.headers.get('authorization') ?? '';

		if (path.startsWith('/img/')) {
			const colors: Record<string, [string, string]> = {
				'/img/alya.svg': ['#7c5cf0', 'Alya'],
				'/img/art-1.svg': ['#e07a5f', 'Cat air'],
				'/img/book-1.svg': ['#3d8b7d', 'Buku'],
				'/img/book-2.svg': ['#5b7cfa', 'Cerita']
			};
			const [color, label] = colors[path] ?? ['#6b6578', 'Foto'];
			return svg(color, label);
		}

		if (path === '/parents/get-otp' && request.method === 'POST') {
			return json({ data: {} });
		}

		if (path === '/app/parents/submit-otp' && request.method === 'POST') {
			const body = (await request.json()) as { phone_number?: string; otp?: string };
			if (body.otp !== '123456') {
				return json({ message: 'Kode OTP salah.' }, 400);
			}
			return json({
				data: { access_token: 'access-1', refresh_token: 'refresh-1' }
			});
		}

		if (path === '/app/parents/refresh-token' && request.method === 'POST') {
			refreshCount += 1;
			console.log(`[mock] refresh #${refreshCount}`);
			return json({
				data: { access_token: 'access-2', refresh_token: 'refresh-2' }
			});
		}

		if (!auth.startsWith('Bearer ')) {
			return json({ message: 'Unauthorized' }, 401);
		}

		if (auth === 'Bearer access-1') {
			return json({ code: '401000', message: 'Token expired' }, 401);
		}

		if (auth !== 'Bearer access-2') {
			return json({ message: 'Unknown token' }, 401);
		}

		if (path === '/parents/profile/info') {
			return json({
				data: {
					parent_name: 'Ibu Sari',
					phone_number: '08123456789',
					students
				}
			});
		}

		if (path === '/parents/v2/activity/list') {
			activityRequestCount += 1;
			const studentId = url.searchParams.get('student_id');
			const typeId = url.searchParams.get('activity_type_id');
			let list = activities;
			if (studentId) {
				list = list.filter((item) =>
					item.students.some((student) => String(student.student_id) === studentId)
				);
			}
			if (typeId) {
				const types: Record<string, string> = { '1': 'Art', '2': 'Outdoor', '3': 'Literacy' };
				list = list.filter((item) => item.display_type_name === types[typeId]);
			}
			return json({
				data: {
					list,
					page: Number(url.searchParams.get('page') ?? 1),
					total: list.length,
					has_next: false
				}
			});
		}

		if (path === '/parents/dropdown/activity/type/list') {
			return json({
				data: {
					list: [
						{ id: 1, display_type_name: 'Art' },
						{ id: 2, display_type_name: 'Outdoor' },
						{ id: 3, display_type_name: 'Literacy' }
					]
				}
			});
		}

		if (path === '/app/parents/logout' && request.method === 'POST') {
			return json({ data: {} });
		}

		console.log(`[mock] 404 ${request.method} ${path}`);
		return json({ message: 'Not found' }, 404);
	}
});

console.log(`[mock] listening on http://127.0.0.1:${server.port}`);
