<script lang="ts">
	import type { Activity } from '$lib/types';
	import { formatCardTime } from '$lib/format';
	import { activityIcon, activityKind } from '$lib/activity-kind';
	import Icon from './Icon.svelte';
	import RichText from './RichText.svelte';
	import VideoPlayer from './VideoPlayer.svelte';

	type Meal = { label: string; value: string; lines: string[] };

	const SAVED_KEY = 'fleedu:saved-activities';

	let {
		activity,
		priority = false,
		onnotify = () => {}
	}: {
		activity: Activity;
		priority?: boolean;
		onnotify?: (message: string) => void;
	} = $props();

	const typeTitle = $derived(activity.type || activity.title || 'Aktivitas');
	const timeLabel = $derived(activity.time ? formatCardTime(activity.time) : '');
	const kind = $derived(activityKind(typeTitle));
	const iconName = $derived(activityIcon(kind));
	const meal = $derived(parseMeal(activity.description));
	const rating = $derived(ratingOf(meal.value));
	const metaLine = $derived([activity.program, activity.room].filter(Boolean).join(' • '));
	const bodyLines = $derived(meal.lines);
	const hasBody = $derived(
		Boolean(meal.label || bodyLines.length || activity.teacher || metaLine)
	);
	const photos = $derived(activity.photos);
	const videos = $derived(activity.videos);

	let activePhoto = $state(0);
	let photoTrack = $state<HTMLDivElement>();
	let activeVideo = $state(0);
	let videoTrack = $state<HTMLDivElement>();
	let sharing = $state(false);
	let saved = $state(false);
	let menu = $state<HTMLDetailsElement>();

	$effect(() => {
		if (!activity.id) return;
		saved = readSaved().includes(activity.id);
	});

	$effect(() => {
		if (!menu) return;
		const onPointerDown = (event: PointerEvent) => {
			if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
		};
		document.addEventListener('pointerdown', onPointerDown);
		return () => document.removeEventListener('pointerdown', onPointerDown);
	});


	function parseMeal(description: string): Meal {
		const lines = description
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean);
		const first = lines[0] ?? '';
		const match = first.match(/^(.+?)\s*[·•]\s*Ate:\s*(.+)$/i);
		if (!match) return { label: '', value: '', lines };
		return { label: match[1].trim(), value: match[2].trim(), lines: lines.slice(1) };
	}

	function ratingOf(value: string): number {
		const text = value.toLowerCase();
		if (!text) return 0;
		if (text.includes('all') || text.includes('habis')) return 4;
		if (text.includes('most') || text.includes('sebagian besar')) return 3;
		if (text.includes('half') || text.includes('setengah')) return 2;
		if (text.includes('little') || text.includes('sedikit')) return 1;
		if (text.includes('none') || text.includes('tidak')) return 0;
		return 2;
	}

	function readSaved(): string[] {
		try {
			const raw = localStorage.getItem(SAVED_KEY);
			if (!raw) return [];
			const value: unknown = JSON.parse(raw);
			if (!Array.isArray(value)) return [];
			return value.filter((entry): entry is string => typeof entry === 'string');
		} catch {
			return [];
		}
	}

	function writeSaved(ids: string[]) {
		try {
			localStorage.setItem(SAVED_KEY, JSON.stringify(ids));
		} catch {
			/* penyimpanan browser bisa diblokir */
		}
	}

	function toggleSave() {
		if (!activity.id) return;
		const ids = new Set(readSaved());
		if (ids.has(activity.id)) {
			ids.delete(activity.id);
			saved = false;
			onnotify('Aktivitas dihapus dari simpanan.');
		} else {
			ids.add(activity.id);
			saved = true;
			onnotify('Aktivitas disimpan.');
		}
		writeSaved([...ids]);
	}

	function shareUrl() {
		return `${window.location.origin}${window.location.pathname}#aktivitas-${activity.id}`;
	}

	function closeMenu() {
		if (menu) menu.open = false;
	}

	async function share() {
		if (sharing) return;
		sharing = true;
		const url = shareUrl();
		const title = activity.title || activity.type || 'Aktivitas anak';
		const text = activity.description
			? activity.description.replace(/\*/g, '').slice(0, 160)
			: `Aktivitas ${title} di Fleedu.`;

		try {
			if (typeof navigator.share === 'function') {
				await navigator.share({ title, text, url });
				onnotify('Aktivitas dibagikan.');
			} else if (navigator.clipboard) {
				await navigator.clipboard.writeText(url);
				onnotify('Tautan aktivitas disalin.');
			} else {
			onnotify('Tidak bisa membagikan saat ini.');
			}
		} catch (cause) {
			if (cause instanceof DOMException && cause.name === 'AbortError') return;
			try {
				if (navigator.clipboard) {
					await navigator.clipboard.writeText(url);
					onnotify('Tautan aktivitas disalin.');
					return;
				}
			} catch {
				/* clipboard juga gagal */
			}
			onnotify('Tidak bisa membagikan saat ini.');
		} finally {
			sharing = false;
		}
	}

	async function shareFromMenu() {
		closeMenu();
		await share();
	}

	async function copyLink() {
		closeMenu();
		try {
			if (!navigator.clipboard) throw new Error('clipboard');
			await navigator.clipboard.writeText(shareUrl());
			onnotify('Tautan aktivitas disalin.');
		} catch {
			onnotify('Tidak bisa menyalin tautan.');
		}
	}

	function scrollCarousel(
		track: HTMLDivElement | undefined,
		index: number,
		count: number,
		setActive: (value: number) => void
	) {
		if (!track || count === 0) return;
		const target = Math.max(0, Math.min(index, count - 1));
		const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		track.scrollTo({ left: target * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
		setActive(target);
	}

	function goPhoto(index: number) {
		scrollCarousel(photoTrack, index, photos.length, (value) => (activePhoto = value));
	}

	function goVideo(index: number) {
		scrollCarousel(videoTrack, index, videos.length, (value) => (activeVideo = value));
	}

	function syncPhoto() {
		if (!photoTrack || photoTrack.clientWidth === 0) return;
		activePhoto = Math.round(photoTrack.scrollLeft / photoTrack.clientWidth);
	}

	function syncVideo() {
		if (!videoTrack || videoTrack.clientWidth === 0) return;
		activeVideo = Math.round(videoTrack.scrollLeft / videoTrack.clientWidth);
	}

	let drag: {
		track: HTMLDivElement;
		pointerId: number;
		startX: number;
		startScroll: number;
		count: number;
		setActive: (value: number) => void;
	} | null = null;

	function startDrag(
		event: PointerEvent,
		track: HTMLDivElement | undefined,
		count: number,
		setActive: (value: number) => void
	) {
		if (!track || event.pointerType !== 'mouse' || event.button !== 0 || count < 2) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest('button, a, video')) return;
		drag = {
			track,
			pointerId: event.pointerId,
			startX: event.clientX,
			startScroll: track.scrollLeft,
			count,
			setActive
		};
		track.classList.add('is-dragging');
		track.setPointerCapture(event.pointerId);
	}

	function moveDrag(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.pointerId) return;
		drag.track.scrollLeft = drag.startScroll - (event.clientX - drag.startX);
	}

	function endDrag(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.pointerId) return;
		const { track, pointerId, count, setActive } = drag;
		drag = null;
		track.classList.remove('is-dragging');
		if (track.hasPointerCapture(pointerId)) track.releasePointerCapture(pointerId);
		const index = Math.max(0, Math.min(count - 1, Math.round(track.scrollLeft / track.clientWidth)));
		scrollCarousel(track, index, count, setActive);
	}
</script>

<article class="activity-card" id={activity.id ? `aktivitas-${activity.id}` : undefined}>
	<header class="activity-head">
		<span class="activity-badge" data-kind={kind}>
			<Icon name={iconName} size={24} />
		</span>
		<div class="activity-heading">
			<h2 class="activity-kind">{typeTitle}</h2>
			{#if timeLabel}
				<p class="activity-date">{timeLabel}</p>
			{/if}
		</div>
		<details class="card-menu" bind:this={menu}>
			<summary class="card-menu__trigger" aria-label="Menu aktivitas" title="Menu aktivitas">
				<Icon name="more-vert" size={22} />
			</summary>
			<div class="card-menu__panel">
				<button type="button" onclick={shareFromMenu} disabled={sharing}>
					<Icon name="share" size={18} />
					Bagikan
				</button>
				<button type="button" onclick={copyLink}>
					<Icon name="link" size={18} />
					Salin tautan
				</button>
			</div>
		</details>
		<svg class="card-sparkle" viewBox="0 0 104 44" aria-hidden="true" focusable="false">
			<g fill="currentColor">
				<path d="M8 1l2.2 4.8L15 8l-4.8 2.2L8 15l-2.2-4.8L1 8l4.8-2.2z" />
				<path d="M8 1l2.2 4.8L15 8l-4.8 2.2L8 15l-2.2-4.8L1 8l4.8-2.2z" transform="translate(28 0)" />
				<path d="M8 1l2.2 4.8L15 8l-4.8 2.2L8 15l-2.2-4.8L1 8l4.8-2.2z" transform="translate(56 0)" />
				<path d="M8 1l2.2 4.8L15 8l-4.8 2.2L8 15l-2.2-4.8L1 8l4.8-2.2z" transform="translate(84 0)" />
				<path d="M8 1l2.2 4.8L15 8l-4.8 2.2L8 15l-2.2-4.8L1 8l4.8-2.2z" transform="translate(14 22)" />
				<path d="M8 1l2.2 4.8L15 8l-4.8 2.2L8 15l-2.2-4.8L1 8l4.8-2.2z" transform="translate(42 22)" />
				<path d="M8 1l2.2 4.8L15 8l-4.8 2.2L8 15l-2.2-4.8L1 8l4.8-2.2z" transform="translate(70 22)" />
			</g>
		</svg>
	</header>

	{#if photos.length}
		<div class="carousel">
			<div
				class="carousel__track"
				bind:this={photoTrack}
				role="group"
				aria-roledescription="carousel"
				aria-label="Foto aktivitas"
				onscroll={syncPhoto}
				onpointerdown={(event) => startDrag(event, photoTrack, photos.length, (value) => (activePhoto = value))}
				onpointermove={moveDrag}
				onpointerup={endDrag}
				onpointercancel={endDrag}
			>
				{#each photos as photo, index (photo)}
					<div
						class="carousel__slide"
						role="group"
						aria-roledescription="slide"
						aria-label={`${index + 1} dari ${photos.length}`}
					>
						<img
							src={photo}
							alt={`Foto ${activity.title || 'aktivitas'} ${index + 1}`}
							loading={priority && index === 0 ? 'eager' : 'lazy'}
							fetchpriority={priority && index === 0 ? 'high' : 'auto'}
							decoding="async"
							draggable="false"
						/>
					</div>
				{/each}
			</div>

			{#if photos.length > 1}
				<div class="carousel__dots" role="group" aria-label="Pilih foto">
					{#each photos as photo, index (photo)}
						<button
							type="button"
							class="carousel__dot"
							class:is-active={activePhoto === index}
							aria-label={`Foto ${index + 1} dari ${photos.length}`}
							aria-current={activePhoto === index ? 'true' : undefined}
							onclick={() => goPhoto(index)}
						>
							<span aria-hidden="true"></span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	{#if videos.length}
		<div class="carousel carousel--video">
			<div
				class="carousel__track carousel__track--video"
				bind:this={videoTrack}
				role="group"
				aria-roledescription="carousel"
				aria-label="Video aktivitas"
				onscroll={syncVideo}
				onpointerdown={(event) => startDrag(event, videoTrack, videos.length, (value) => (activeVideo = value))}
				onpointermove={moveDrag}
				onpointerup={endDrag}
				onpointercancel={endDrag}
			>
				{#each videos as video, index (video.url)}
					<div
						class="carousel__slide carousel__slide--video"
						role="group"
						aria-roledescription="slide"
						aria-label={`${index + 1} dari ${videos.length}`}
					>
						<VideoPlayer
							src={video.url}
							poster={video.poster}
							label={`Video aktivitas ${index + 1}`}
						/>
					</div>
				{/each}
			</div>

			{#if videos.length > 1}
				<div class="carousel__dots" role="group" aria-label="Pilih video">
					{#each videos as video, index (video.url)}
						<button
							type="button"
							class="carousel__dot"
							class:is-active={activeVideo === index}
							aria-label={`Video ${index + 1} dari ${videos.length}`}
							aria-current={activeVideo === index ? 'true' : undefined}
							onclick={() => goVideo(index)}
						>
							<span aria-hidden="true"></span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	<div class="activity-actions">
		<button
			class="heart-button"
			class:is-saved={saved}
			type="button"
			onclick={toggleSave}
			disabled={!activity.id}
			aria-pressed={saved}
			aria-label={saved ? 'Hapus aktivitas dari simpanan' : 'Simpan aktivitas'}
			title={saved ? 'Hapus dari simpanan' : 'Simpan aktivitas'}
		>
			<Icon name={saved ? 'heart-filled' : 'heart'} size={26} />
		</button>
		{#if activity.commentCount !== null && activity.commentCount > 0}
			<span class="activity-comments">
				<Icon name="comment" size={18} />
				{activity.commentCount} komentar
			</span>
		{/if}
	</div>

	{#if hasBody}
		<div class="activity-body">
			{#if meal.label}
				<div class="meal-row">
					<span class="meal-label">{meal.label}</span>
					<span
						class="meal-bars"
						role="img"
						aria-label={`${meal.value}, ${rating} dari 4`}
					>
						{#each [0, 1, 2, 3] as index}
							<span class="meal-bar" class:is-on={index < rating}></span>
						{/each}
					</span>
					<span class="meal-value">{meal.value}</span>
				</div>
			{/if}
			{#each bodyLines as line, index (index)}
				<p class="activity-description"><RichText text={line} /></p>
			{/each}
			{#if activity.teacher}
				<p class="activity-teacher">{activity.teacher}</p>
			{/if}
			{#if metaLine}
				<p class="activity-meta">{metaLine}</p>
			{/if}
		</div>
	{/if}
</article>
