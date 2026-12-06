<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		open = $bindable(false),
		title,
		children
	}: { open: boolean; title: string; children: Snippet } = $props();

	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	function close() {
		dialog?.close();
	}
</script>

<dialog
	bind:this={dialog}
	class="sheet"
	aria-label={title}
	onclose={() => (open = false)}
	onclick={(event) => {
		if (event.target === dialog) close();
	}}
>
	<div class="sheet__panel">
		<div class="sheet__handle" aria-hidden="true"></div>
		<header class="sheet__head">
			<h2>{title}</h2>
			<button class="icon-button" type="button" onclick={close} aria-label="Tutup">
				<Icon name="close" size={22} />
			</button>
		</header>
		<div class="sheet__body">
			{@render children()}
		</div>
	</div>
</dialog>
