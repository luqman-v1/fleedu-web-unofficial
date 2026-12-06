<script module lang="ts">
	let activeVideo: HTMLVideoElement | null = null;
</script>

<script lang="ts">
	import Icon from './Icon.svelte';

	let {
		src,
		poster,
		label
	}: { src: string; poster: string; label: string } = $props();

	const rates = [1, 1.5, 2];
	let shell = $state<HTMLDivElement>();
	let video = $state<HTMLVideoElement>();
	let progressEl = $state<HTMLDivElement>();
	let playing = $state(false);
	let muted = $state(true);
	let progress = $state(0);
	let failed = $state(false);
	let rate = $state(1);
	let duration = $state(0);
	let elapsed = $state(0);
	let userMuted: boolean | null = null;
	let seeking = $state(false);

	$effect(() => {
		if (!shell || !video) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[0];
				if (!entry || !video) return;
				if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
					playVisible();
				} else {
					video.pause();
				}
			},
			{ threshold: [0.6] }
		);
		observer.observe(shell);
		return () => observer.disconnect();
	});

	function playVisible() {
		if (!video) return;
		if (activeVideo && activeVideo !== video) activeVideo.pause();
		if (userMuted === true) {
			video.muted = true;
			muted = true;
		} else {
			video.muted = false;
			muted = false;
		}
		void video.play().catch((cause: unknown) => {
			if (!video) return;
			if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
				video.muted = true;
				muted = true;
				void video.play().catch(() => {});
			}
		});
	}

	function markFailed() {
		if (video?.error && video.error.code !== 1) failed = true;
	}

	function togglePlay() {
		if (!video) return;
		if (video.paused) {
			if (activeVideo && activeVideo !== video) activeVideo.pause();
			failed = false;
			if (userMuted !== true) {
				video.muted = false;
				muted = false;
			}
			void video.play().catch(markFailed);
		} else {
			video.pause();
		}
	}

	function toggleMute() {
		if (!video) return;
		video.muted = !video.muted;
		muted = video.muted;
		userMuted = muted;
	}

	function cycleRate() {
		const index = rates.indexOf(rate);
		rate = rates[(index + 1) % rates.length];
		if (video) video.playbackRate = rate;
	}

	function clock(seconds: number) {
		if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
		const total = Math.floor(seconds);
		return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
	}

	function seekToPointer(event: PointerEvent) {
		if (!video || !progressEl) return;
		const rect = progressEl.getBoundingClientRect();
		if (rect.width === 0) return;
		const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
		if (Number.isFinite(video.duration) && video.duration > 0) {
			video.currentTime = ratio * video.duration;
			elapsed = video.currentTime;
			progress = ratio * 100;
		}
	}

	function seekStart(event: PointerEvent) {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		if (!progressEl) return;
		seeking = true;
		progressEl.setPointerCapture(event.pointerId);
		seekToPointer(event);
		event.preventDefault();
	}

	function seekMove(event: PointerEvent) {
		if (seeking) seekToPointer(event);
	}

	function seekEnd(event: PointerEvent) {
		if (!seeking || !progressEl) return;
		seeking = false;
		if (progressEl.hasPointerCapture(event.pointerId)) {
			progressEl.releasePointerCapture(event.pointerId);
		}
	}

	function seekKey(event: KeyboardEvent) {
		if (!video) return;
		const max = Number.isFinite(video.duration) ? video.duration : 0;
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			const delta = event.key === 'ArrowLeft' ? -5 : 5;
			video.currentTime = Math.min(max, Math.max(0, video.currentTime + delta));
		} else if (event.key === 'Home') {
			event.preventDefault();
			video.currentTime = 0;
		} else if (event.key === 'End' && max > 0) {
			event.preventDefault();
			video.currentTime = max;
		}
	}

	function retry() {
		if (!video) return;
		failed = false;
		video.load();
		video.playbackRate = rate;
		if (userMuted !== true) {
			video.muted = false;
			muted = false;
		}
		void video.play().catch(markFailed);
	}
</script>

<div class="video-shell" bind:this={shell}>
	<!-- svelte-ignore a11y_media_has_caption -->
	<video
		bind:this={video}
		{src}
		poster={poster || undefined}
		muted
		loop
		playsinline
		preload="none"
		aria-label={label}
		onplay={() => {
			if (activeVideo && activeVideo !== video) activeVideo.pause();
			activeVideo = video ?? null;
			playing = true;
			failed = false;
		}}
		onpause={() => {
			playing = false;
			if (activeVideo === video) activeVideo = null;
		}}
		onloadedmetadata={() => {
			if (!video) return;
			if (Number.isFinite(video.duration)) duration = video.duration;
			video.playbackRate = rate;
		}}
		ontimeupdate={() => {
			if (!video) return;
			if (Number.isFinite(video.duration)) duration = video.duration;
			elapsed = video.currentTime;
			progress = duration > 0 ? (video.currentTime / duration) * 100 : 0;
		}}
		onerror={() => {
			playing = false;
			markFailed();
		}}
	></video>

	<button
		class="video-toggle"
		type="button"
		onclick={togglePlay}
		aria-label={playing ? 'Jeda video' : 'Putar video'}
	>
		<span class="video-play" class:is-playing={playing} aria-hidden="true">
			<Icon name={playing ? 'pause' : 'play'} size={30} />
		</span>
	</button>

	<button
		class="video-mute"
		type="button"
		onclick={toggleMute}
		aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
	>
		<Icon name={muted ? 'volume-off' : 'volume-up'} size={20} />
	</button>

	<button
		class="video-rate"
		type="button"
		onclick={cycleRate}
		aria-label={`Kecepatan putar ${rate} kali`}
		title="Ubah kecepatan video"
	>
		{rate}x
	</button>

	<div
		class="video-progress"
		class:is-seeking={seeking}
		bind:this={progressEl}
		role="slider"
		tabindex="0"
		aria-label="Waktu video"
		aria-valuemin={0}
		aria-valuemax={Math.round(duration)}
		aria-valuenow={Math.round(elapsed)}
		aria-valuetext={`${clock(elapsed)} dari ${clock(duration)}`}
		onpointerdown={seekStart}
		onpointermove={seekMove}
		onpointerup={seekEnd}
		onpointercancel={seekEnd}
		onkeydown={seekKey}
	>
		<span style={`width:${progress}%`}></span>
	</div>

	{#if failed}
		<div class="video-error" role="alert">
			<p>Video tidak bisa diputar.</p>
			<button class="video-retry" type="button" onclick={retry}>Coba lagi</button>
		</div>
	{/if}
</div>
