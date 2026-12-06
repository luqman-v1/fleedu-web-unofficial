<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { PageData } from './$types';
	import { goto } from '$app/navigation';
	import ActivityCard from '$lib/components/ActivityCard.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { iconForActivityName } from '$lib/activity-kind';
	import Sheet from '$lib/components/Sheet.svelte';
	import { errorMessageOf, isActivityPage } from '$lib/guards';

	let { data }: { data: PageData } = $props();

	const students = $derived(data.profile.students);
	const types = $derived(data.types);
	const parentName = $derived(data.profile.parentName || 'Orang tua');
	const parentPhone = $derived(data.profile.phone || '');

	let selectedStudent = $state(untrack(() => data.profile.students[0]?.id ?? 'all'));
	let selectedType = $state('');
	let items = $state(untrack(() => data.initial.items));
	let page = $state(untrack(() => data.initial.page));
	let hasMore = $state(untrack(() => data.initial.hasMore));
	let loading = $state(false);
	let loadingMore = $state(false);
	let error = $state('');
	let loadMoreError = $state('');
	let sentinel = $state<HTMLDivElement>();
	let requestId = 0;

	let searchOpen = $state(false);
	let query = $state('');
	let searchInput = $state<HTMLInputElement>();
	let topSearchButton = $state<HTMLButtonElement>();
	let accountOpen = $state(false);
	let childOpen = $state(false);
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | undefined;

	const activeStudent = $derived(students.find((student) => student.id === selectedStudent) ?? null);
	const activeLabel = $derived(
		activeStudent ? activeStudent.nickname || activeStudent.name : 'anak ini'
	);
	const hasActiveFilter = $derived(
		selectedStudent !== 'all' || Boolean(selectedType) || Boolean(query.trim())
	);

	const filteredItems = $derived.by(() => {
		const term = query.trim().toLocaleLowerCase('id-ID');
		if (!term) return items;
		return items.filter((activity) => {
			const haystack = [
				activity.title,
				activity.type,
				activity.description,
				activity.teacher,
				...activity.students.map((student) => student.name)
			]
				.join(' ')
				.toLocaleLowerCase('id-ID');
			return haystack.includes(term);
		});
	});


	$effect(() => () => {
		if (toastTimer) clearTimeout(toastTimer);
	});

	$effect(() => {
		if (!items.length) return;
		const hash = window.location.hash;
		if (!hash.startsWith('#aktivitas-')) return;
		const target = document.getElementById(hash.slice(1));
		if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
	});

	function searchParams(targetPage: number): URLSearchParams {
		const params = new URLSearchParams({ page: String(targetPage), limit: '10' });
		if (selectedStudent !== 'all') params.set('student_id', selectedStudent);
		if (selectedType) params.set('activity_type_id', selectedType);
		return params;
	}

	async function reload() {
		const id = ++requestId;
		loading = true;
		loadMoreError = '';
		error = '';
		try {
			const response = await fetch(`/api/activities?${searchParams(1)}`);
			const payload: unknown = await response.json();
			if (!response.ok) {
				throw new Error(errorMessageOf(payload, 'Gagal memuat aktivitas.'));
			}
			if (!isActivityPage(payload)) {
				throw new Error('Gagal memuat aktivitas. Coba lagi.');
			}
			if (id !== requestId) return;
			items = payload.items;
			page = payload.page;
			hasMore = payload.hasMore;
		} catch (cause) {
			if (id !== requestId) return;
			error = cause instanceof Error ? cause.message : 'Gagal memuat aktivitas.';
		} finally {
			if (id === requestId) loading = false;
		}
	}

	async function loadMore() {
		if (loading || loadingMore || !hasMore) return;
		loadingMore = true;
		loadMoreError = '';
		try {
			const response = await fetch(`/api/activities?${searchParams(page + 1)}`);
			const payload: unknown = await response.json();
			if (!response.ok) {
				throw new Error(errorMessageOf(payload, 'Gagal memuat aktivitas berikutnya.'));
			}
			if (!isActivityPage(payload)) {
				throw new Error('Gagal memuat aktivitas. Coba lagi.');
			}
			items = [...items, ...payload.items];
			page = payload.page;
			hasMore = payload.hasMore;
		} catch (cause) {
			loadMoreError =
				cause instanceof Error ? cause.message : 'Gagal memuat aktivitas berikutnya.';
		} finally {
			loadingMore = false;
		}
	}

	$effect(() => {
		if (!sentinel || !hasMore || loading || loadingMore || loadMoreError || error || query.trim()) {
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) void loadMore();
			},
			{ rootMargin: '600px 0px' }
		);
		observer.observe(sentinel);
		return () => observer.disconnect();
	});

	function selectStudent(id: string) {
		if (selectedStudent === id) return;
		selectedStudent = id;
		void reload();
	}

	function chooseStudent(id: string) {
		childOpen = false;
		selectStudent(id);
	}

	function selectType(id: string) {
		if (selectedType === id) return;
		selectedType = id;
		void reload();
	}

	function resetFilters() {
		selectedStudent = 'all';
		selectedType = '';
		query = '';
		searchOpen = false;
		void reload();
	}

	async function toggleSearch() {
		if (searchOpen) {
			searchOpen = false;
			query = '';
			return;
		}
		searchOpen = true;
		await tick();
		searchInput?.focus();
		searchInput?.scrollIntoView({ block: 'nearest' });
	}

	function focusSearchTrigger() {
		topSearchButton?.focus();
	}

	function clearSearch() {
		if (query) {
			query = '';
			searchInput?.focus();
			return;
		}
		searchOpen = false;
		requestAnimationFrame(focusSearchTrigger);
	}

	function onSearchKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		searchOpen = false;
		query = '';
		requestAnimationFrame(focusSearchTrigger);
	}

	function notify(message: string) {
		toast = message;
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 3200);
	}

	async function logout() {
		await fetch('/api/auth/logout', { method: 'POST' });
		await goto('/login', { invalidateAll: true });
	}
</script>

<svelte:head>
	<title>{activeStudent ? activeStudent.name : 'Aktivitas'} · Fleedu Web</title>
	<meta name="theme-color" content="#ffffff" />
</svelte:head>

<a class="skip-link" href="#feed">Lewati ke aktivitas</a>

<header class="top-app-bar">
	<div class="top-app-bar__inner">
		<button
			class="child-trigger"
			type="button"
			onclick={() => (childOpen = true)}
			aria-label="Pilih anak"
			aria-haspopup="dialog"
			aria-expanded={childOpen}
		>
			<span class="child-trigger__name">{activeStudent ? activeStudent.name : 'Semua anak'}</span>
			<Icon name="chevron-down" size={20} />
		</button>
		<div class="top-app-bar__actions">
			<button
				class="icon-button topbar-search"
				type="button"
				bind:this={topSearchButton}
				aria-expanded={searchOpen}
				aria-controls={searchOpen ? 'feed-search' : undefined}
				aria-label="Cari aktivitas"
				onclick={toggleSearch}
			>
				<Icon name="search" size={24} />
			</button>
			<button
				class="account-trigger"
				type="button"
				onclick={() => (accountOpen = true)}
				aria-label={`Buka akun ${parentName}`}
				aria-haspopup="dialog"
				aria-expanded={accountOpen}
				title={parentName}
			>
				<Avatar name={parentName} size={34} alt="" />
			</button>
		</div>
	</div>
</header>

<main class="page" id="feed">
	{#if searchOpen}
		<div class="search-wrap" id="feed-search">
			<div class="search-field" role="search">
				<Icon name="search" size={22} />
				<input
					bind:this={searchInput}
					bind:value={query}
					type="search"
					placeholder="Cari anak, guru, atau kegiatan"
					aria-label="Cari aktivitas"
					onkeydown={onSearchKeydown}
				/>
				<button
					class="icon-button"
					type="button"
					onclick={clearSearch}
					aria-label={query ? 'Hapus pencarian' : 'Tutup pencarian'}
				>
					<Icon name="close" size={20} />
				</button>
			</div>
		</div>
	{/if}

	<div class="filter-row" role="group" aria-label="Filter jenis aktivitas">
		<button
			class="filter-chip filter-chip--all"
			class:is-active={!selectedType}
			aria-pressed={!selectedType}
			type="button"
			onclick={() => selectType('')}
		>
			Semua
		</button>
		{#each types as type (type.id)}
			<button
				class="filter-chip"
				class:is-active={selectedType === type.id}
				aria-pressed={selectedType === type.id}
				type="button"
				onclick={() => selectType(type.id)}
			>
				<span class="filter-chip__icon">
					<Icon name={iconForActivityName(type.name)} size={18} />
				</span>
				{type.name}
			</button>
		{/each}
	</div>

	{#if error && !loading}
		<div class="error-state" role="alert">
			<Icon name="error" size={22} />
			<div>
				<strong>Gagal memuat aktivitas</strong>
				<p>{error}</p>
			</div>
			<button class="text-button" type="button" onclick={reload}>Coba lagi</button>
		</div>
	{/if}

	{#if loading}
		<div class="feed" aria-busy="true" aria-label="Memuat aktivitas">
			{#each [1, 2] as skeleton (skeleton)}
				<article class="activity-card skeleton-card" aria-hidden="true">
					<div class="skeleton-head">
						<span class="skeleton-avatar"></span>
						<span class="skeleton-line w40"></span>
					</div>
					<div class="skeleton-media"></div>
					<div class="skeleton-body">
						<span class="skeleton-line w80"></span>
						<span class="skeleton-line w60"></span>
					</div>
				</article>
			{/each}
		</div>
	{:else if filteredItems.length === 0}
		<div class="empty-state">
			<span class="empty-state__icon"><Icon name={query ? 'search' : 'group'} size={28} /></span>
			{#if query.trim()}
				<h2>Tidak ada yang cocok</h2>
				<p>
					Tidak ada aktivitas yang memuat "{query.trim()}". Coba kata lain atau hapus pencarian.
				</p>
				<button class="outlined-button" type="button" onclick={clearSearch}>
					Hapus pencarian
				</button>
			{:else if hasActiveFilter}
				<h2>Belum ada aktivitas untuk filter ini</h2>
				<p>
					{selectedStudent === 'all'
						? 'Coba jenis aktivitas lain.'
						: `Belum ada kegiatan untuk ${activeLabel}.`}
				</p>
				<button class="outlined-button" type="button" onclick={resetFilters}>
					Tampilkan semua aktivitas
				</button>
			{:else}
				<h2>Belum ada aktivitas</h2>
				<p>Guru belum membagikan kegiatan untuk anak Anda. Coba muat ulang beberapa saat lagi.</p>
				<button class="outlined-button" type="button" onclick={reload}>Muat ulang</button>
			{/if}
		</div>
	{:else}
		<div class="feed">
			{#each filteredItems as activity, index (activity.id || `${page}-${index}`)}
				<ActivityCard {activity} priority={index === 0} onnotify={notify} />
			{/each}
		</div>
		{#if hasMore}
			<div class="feed-sentinel" bind:this={sentinel} aria-hidden="true"></div>
		{/if}
		{#if loadingMore}
			<div class="feed-loader" role="status">
				<span class="spinner" aria-hidden="true"></span>
				<span>Memuat aktivitas lain…</span>
			</div>
		{/if}
		{#if loadMoreError}
			<div class="error-state error-state--inline" role="alert">
				<Icon name="error" size={20} />
				<div>
					<strong>Gagal memuat aktivitas berikutnya</strong>
					<p>{loadMoreError}</p>
				</div>
				<button class="text-button" type="button" onclick={loadMore}>Coba lagi</button>
			</div>
		{/if}
		{#if hasMore && query.trim() && !loadMoreError}
			<button
				class="outlined-button load-more"
				type="button"
				onclick={loadMore}
				disabled={loadingMore}
			>
				{loadingMore ? 'Memuat…' : 'Muat aktivitas lain'}
			</button>
		{/if}
	{/if}

</main>


<Sheet bind:open={accountOpen} title="Akun">
	<div class="account">
		<div class="account__head">
			<Avatar name={parentName} size={56} alt="" />
			<div>
				<strong>{parentName}</strong>
				{#if parentPhone}<span class="account__phone">{parentPhone}</span>{/if}
			</div>
		</div>
		{#if students.length}
			<div class="account__group">
				<h3>Anak terdaftar</h3>
				<ul>
					{#each students as student (student.id)}
						<li>
							<Avatar name={student.name} photo={student.photo} size={36} alt="" />
							<span>{student.name}</span>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
		<button class="outlined-button account__logout" type="button" onclick={logout}>
			<Icon name="logout" size={20} />
			Keluar dari akun
		</button>
	</div>
</Sheet>

<Sheet bind:open={childOpen} title="Pilih anak">
	<div class="child-picker">
		<button
			type="button"
			class:is-active={selectedStudent === 'all'}
			onclick={() => chooseStudent('all')}
		>
			<span class="child-picker__avatar"><Icon name="group" size={24} /></span>
			<span class="child-picker__text">
				<strong>Semua anak</strong>
				<small>Semua aktivitas</small>
			</span>
			{#if selectedStudent === 'all'}<Icon name="check" size={20} />{/if}
		</button>
		{#each students as student (student.id)}
			<button
				type="button"
				class:is-active={selectedStudent === student.id}
				onclick={() => chooseStudent(student.id)}
			>
				<span class="child-picker__avatar">
					<Avatar name={student.name} photo={student.photo} size={44} alt="" />
				</span>
				<span class="child-picker__text">
					<strong>{student.name}</strong>
					{#if student.nickname}<small>{student.nickname}</small>{/if}
				</span>
				{#if selectedStudent === student.id}<Icon name="check" size={20} />{/if}
			</button>
		{/each}
	</div>
</Sheet>

{#if toast}
	<div class="snackbar" role="status" aria-live="polite">{toast}</div>
{/if}
