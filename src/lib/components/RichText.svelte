<script lang="ts">
	type Piece = { text: string; strong: boolean };

	let { text }: { text: string } = $props();

	const pieces = $derived(parse(text));

	function parse(input: string): Piece[] {
		const result: Piece[] = [];
		const pattern = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
		let last = 0;
		let match: RegExpExecArray | null;

		while ((match = pattern.exec(input))) {
			if (match.index > last) {
				result.push({ text: input.slice(last, match.index), strong: false });
			}
			result.push({ text: match[1] ?? match[2] ?? '', strong: true });
			last = match.index + match[0].length;
		}

		if (last < input.length) {
			result.push({ text: input.slice(last), strong: false });
		}
		return result;
	}
</script>

{#each pieces as piece}{#if piece.strong}<strong>{piece.text}</strong>{:else}{piece.text}{/if}{/each}
