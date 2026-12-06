<script lang="ts">
	let {
		name,
		photo,
		size = 32,
		alt
	}: { name: string; photo?: string; size?: number; alt?: string } = $props();

	const initials = $derived(
		name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('') || '?'
	);
</script>

{#if photo}
	<img
		class="avatar"
		src={photo}
		alt={alt ?? name}
		width={size}
		height={size}
		style={`--avatar-size:${size}px`}
		loading="lazy"
		decoding="async"
	/>
{:else}
	<span class="avatar avatar--fallback" style={`--avatar-size:${size}px`} aria-hidden="true">
		{initials}
	</span>
{/if}
