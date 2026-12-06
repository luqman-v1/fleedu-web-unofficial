export function normalizePhone(input: unknown): string {
	if (typeof input !== 'string') return '';
	let digits = input.replace(/[^\d]/g, '');
	if (digits.startsWith('62')) digits = '0' + digits.slice(2);
	else if (digits.startsWith('8')) digits = '0' + digits;
	if (!/^0\d{8,14}$/.test(digits)) return '';
	return digits;
}
