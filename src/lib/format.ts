const JAKARTA_OFFSET = '+07:00';

const MONTHS: Record<string, string> = {
	jan: '01',
	feb: '02',
	mar: '03',
	apr: '04',
	mei: '05',
	may: '05',
	jun: '06',
	jul: '07',
	agu: '08',
	aug: '08',
	sep: '09',
	okt: '10',
	oct: '10',
	nov: '11',
	des: '12',
	dec: '12'
};

const LONG_MONTHS: Record<string, string> = {
	january: '01',
	february: '02',
	march: '03',
	april: '04',
	may: '05',
	june: '06',
	july: '07',
	august: '08',
	september: '09',
	october: '10',
	november: '11',
	december: '12'
};

const ZONES: Record<string, string> = {
	WIB: '+07:00',
	WITA: '+08:00',
	WIT: '+09:00'
};

/** Contoh: "Fri, 04 Dec 2026 18:01:00 WIB". */
function parseZonedText(value: string): Date | null {
	const match = value.match(
		/^(?:[A-Za-z]{3},?\s+)?(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?(?:\s*(WIB|WITA|WIT))?$/i
	);
	if (!match) return null;

	const month = MONTHS[match[2].slice(0, 3).toLowerCase()];
	if (!month) return null;

	const offset = ZONES[(match[7] ?? 'WIB').toUpperCase()] ?? JAKARTA_OFFSET;
	const date = new Date(
		`${match[3]}-${month}-${match[1].padStart(2, '0')}T${match[4]}:${match[5]}:${match[6] ?? '00'}${offset}`
	);
	return Number.isNaN(date.getTime()) ? null : date;
}

function parseMonthFirst(value: string): Date | null {
	const match = value.match(
		/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})(?:(?:\s+at\s+|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
	);
	if (!match) return null;

	const month = LONG_MONTHS[match[1].toLowerCase()];
	if (!month) return null;

	const date = new Date(
		`${match[3]}-${month}-${match[2].padStart(2, '0')}T${(match[4] ?? '00').padStart(2, '0')}:${match[5] ?? '00'}:${match[6] ?? '00'}+07:00`
	);
	return Number.isNaN(date.getTime()) ? null : date;
}

function toDate(value: string): Date | null {
	if (!value) return null;

	const zoned = parseZonedText(value.trim());
	if (zoned) return zoned;

	const longDate = parseMonthFirst(value.trim());
	if (longDate) return longDate;

	let normalized = value.trim();
	if (!normalized.includes('T') && normalized.includes(' ')) {
		normalized = normalized.replace(' ', 'T');
	}
	if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) {
		normalized += JAKARTA_OFFSET;
	}
	const date = new Date(normalized);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Jam aktivitas dari API adalah wall-clock sekolah (WIB). Format dibuat
 * deterministik supaya hasil SSR dan browser sama.
 */
export function formatActivityTime(value: string): string {
	const date = toDate(value);
	if (!date) return value;
	return new Intl.DateTimeFormat('id-ID', {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'Asia/Jakarta'
	}).format(date);
}

/** Format tanggal kartu seperti aplikasi Android: December 04, 2026 at 18:01. */
export function formatCardTime(value: string): string {
	const date = toDate(value);
	if (!date) return value;
	const day = new Intl.DateTimeFormat('en-US', {
		month: 'long',
		day: '2-digit',
		year: 'numeric',
		timeZone: 'Asia/Jakarta'
	}).format(date);
	const time = new Intl.DateTimeFormat('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: 'Asia/Jakarta'
	}).format(date);
	return `${day} at ${time}`;
}
