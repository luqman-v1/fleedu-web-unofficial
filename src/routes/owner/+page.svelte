<script lang="ts">
	import { goto } from '$app/navigation';
	import { tick } from 'svelte';
	import { errorMessageOf, isRecord } from '$lib/guards';
	import Icon from '$lib/components/Icon.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let step = $state<'key' | 'otp'>('key');
	let key = $state('');
	let phone = $state('');
	let otp = $state('');
	let busy = $state(false);
	let error = $state('');
	let otpInput = $state<HTMLInputElement>();

	type ShareLink = {
		token: string;
		label: string;
		origin: string;
		createdAt: number;
		expiresAt: number;
		maxUses: number;
		uses: number;
	};

	let shareLinks = $state<ShareLink[]>([]);
	let shareLabel = $state('');
	let shareBusy = $state(false);
	let shareNotice = $state('');
	let copiedToken = $state('');

	$effect(() => {
		if (data.unlocked) void refreshLinks();
	});

	function formatDate(value: number): string {
		return new Intl.DateTimeFormat('id-ID', {
			dateStyle: 'medium',
			timeZone: 'Asia/Jakarta'
		}).format(new Date(value));
	}

	function shareUrl(token: string): string {
		return `${window.location.origin}/s/${token}`;
	}

	async function createLink(event: SubmitEvent) {
		event.preventDefault();
		if (shareBusy) return;
		shareBusy = true;
		shareNotice = '';
		try {
			const response = await fetch('/api/owner/share', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ label: shareLabel.trim(), days: 30 })
			});
			const payload: unknown = await response.json().catch(() => null);
			if (!response.ok) throw new Error(errorMessageOf(payload, 'Gagal membuat tautan.'));
			shareLabel = '';
			await refreshLinks();
			shareNotice = 'Tautan dibuat.';
		} catch (cause) {
			shareNotice = cause instanceof Error ? cause.message : 'Gagal membuat tautan.';
		} finally {
			shareBusy = false;
		}
	}

	async function refreshLinks() {
		const response = await fetch('/api/owner/share');
		const payload: unknown = await response.json().catch(() => null);
		if (response.ok && isRecord(payload) && Array.isArray(payload.links)) {
			shareLinks = payload.links as ShareLink[];
		}
	}

	async function copyLink(token: string) {
		try {
			await navigator.clipboard.writeText(shareUrl(token));
			copiedToken = token;
			setTimeout(() => (copiedToken = ''), 2000);
		} catch {
			shareNotice = 'Tidak bisa menyalin tautan.';
		}
	}

	async function removeLink(token: string) {
		await fetch('/api/owner/share', {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ token })
		});
		await refreshLinks();
	}

	async function postJson(url: string, body: unknown): Promise<unknown> {
		const response = await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		const payload: unknown = await response.json().catch(() => null);
		if (!response.ok) {
			throw new Error(errorMessageOf(payload, 'Permintaan gagal. Coba lagi.'));
		}
		return payload;
	}

	async function submitKey(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		error = '';
		if (!key.trim()) {
			error = 'Kunci belum diisi.';
			return;
		}
		if (phone.trim().length < 8) {
			error = 'Nomor HP belum lengkap.';
			return;
		}

		busy = true;
		try {
			// Kunci 먼저, supaya nomor HP hanya dikirim ke server yang sudah
			// dikenali sebagai pemilik.
			await postJson('/api/owner/login', { key: key.trim() });
			await postJson('/api/owner/request-otp', { phone_number: phone.trim() });
			step = 'otp';
			await tick();
			otpInput?.focus();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Permintaan gagal. Coba lagi.';
		} finally {
			busy = false;
		}
	}

	async function submitOtp(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		error = '';
		if (otp.length < 4) {
			error = 'Kode OTP belum lengkap.';
			return;
		}
		busy = true;
		try {
			await postJson('/api/owner/verify', { phone_number: phone.trim(), otp });
			await goto('/', { invalidateAll: true });
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Kode OTP tidak valid.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Pemilik · Fleedu Web</title>
	<meta name="theme-color" content="#FBF8FF" />
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<main class="auth-page">
	<div class="auth-shell">
		<div class="auth-brand">
			<span class="brand-mark" aria-hidden="true">F</span>
			<div class="auth-brand__copy">
				<strong>Fleedu</strong>
			</div>
		</div>

		<section class="auth-card" aria-labelledby="owner-title">
			{#if !data.configured}
				<h1 id="owner-title">Pemilik belum diatur</h1>
				<p class="auth-lead">
					Aplikasi ini sedang dalam mode pemilik, tapi kunci pemilik belum diisi di
					konfigurasi server.
				</p>
			{:else if data.unlocked}
				<h1 id="owner-title">Sesi aktif</h1>
				<p class="auth-lead">Anda sudah masuk di perangkat ini.</p>
				<button class="filled-button" type="button" onclick={() => goto('/')}>
					Buka aplikasi
				</button>

				<form class="auth-form" onsubmit={createLink}>
					<div>
						<div class="field">
							<input
								id="share-label"
								type="text"
								placeholder=" "
								maxlength="60"
								bind:value={shareLabel}
								disabled={shareBusy}
							/>
							<label for="share-label">Label tautan</label>
						</div>
						<p class="field-hint">Opsional, untuk memudahkan Anda mengenali tautannya.</p>
					</div>

					<button class="filled-button" type="submit" disabled={shareBusy}>
						{shareBusy ? 'Membuat…' : 'Buat tautan berbagi'}
					</button>
				</form>

				{#if shareNotice}
					<div class="auth-notice" role="status">{shareNotice}</div>
				{/if}

				{#if shareLinks.length}
					<div class="account__group">
						<h3>Tautan berbagi</h3>
						<ul class="share-list">
							{#each shareLinks as link (link.token)}
								<li>
									<div class="share-list__text">
										<strong>{link.label || 'Tautan tanpa label'}</strong>
										<small>
											Berlaku sampai {formatDate(link.expiresAt)}
											{#if link.maxUses > 0}
												· {link.uses}/{link.maxUses} dipakai
											{/if}
										</small>
									</div>
									<div class="share-list__actions">
										<button
											class="text-button"
											type="button"
											onclick={() => copyLink(link.token)}
										>
											{copiedToken === link.token ? 'Tersalin' : 'Salin'}
										</button>
										<button
											class="text-button"
											type="button"
											onclick={() => removeLink(link.token)}
										>
											Hapus
										</button>
									</div>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			{:else if step === 'key'}
				<h1 id="owner-title">Masuk sebagai pemilik</h1>
				<p class="auth-lead">Masukkan kunci pemilik dan nomor HP Anda.</p>

				<form class="auth-form" onsubmit={submitKey}>
					<div>
						<div class="field">
							<input
								id="owner-key"
								type="password"
								autocomplete="current-password"
								placeholder=" "
								bind:value={key}
								disabled={busy}
								required
							/>
							<label for="owner-key">Kunci pemilik</label>
						</div>
					</div>

					<div>
						<div class="field">
							<input
								id="owner-phone"
								type="tel"
								inputmode="tel"
								autocomplete="tel"
								enterkeyhint="send"
								placeholder=" "
								maxlength="18"
								bind:value={phone}
								disabled={busy}
								required
							/>
							<label for="owner-phone">Nomor HP</label>
						</div>
						<p class="field-hint">Contoh: 08xxxxxxxxxx</p>
					</div>

					{#if error}
						<div class="auth-error" role="alert">
							<Icon name="error" size={18} />
							<span>{error}</span>
						</div>
					{/if}

					<button class="filled-button" type="submit" disabled={busy}>
						{busy ? 'Memeriksa…' : 'Kirim kode OTP'}
					</button>
				</form>
			{:else}
				<h1 id="owner-title">Masukkan kode OTP</h1>
				<p class="auth-lead">
					Kode dikirim ke <strong>{phone}</strong>. Periksa SMS atau WhatsApp.
				</p>

				<form class="auth-form" onsubmit={submitOtp}>
					<div>
						<div class="field otp">
							<input
								id="owner-otp"
								bind:this={otpInput}
								bind:value={otp}
								oninput={() => (otp = otp.replace(/\D/g, '').slice(0, 6))}
								type="text"
								inputmode="numeric"
								autocomplete="one-time-code"
								enterkeyhint="done"
								spellcheck="false"
								maxlength="6"
								placeholder=" "
								disabled={busy}
								required
							/>
							<label for="owner-otp">Kode OTP</label>
						</div>
						<p class="field-hint">6 digit dari SMS atau WhatsApp.</p>
					</div>

					{#if error}
						<div class="auth-error" role="alert">
							<Icon name="error" size={18} />
							<span>{error}</span>
						</div>
					{/if}

					<button class="filled-button" type="submit" disabled={busy || otp.length < 4}>
						{busy ? 'Memverifikasi…' : 'Masuk'}
					</button>
				</form>

				<div class="auth-links">
					<button class="text-button" type="button" onclick={() => (step = 'key')}>
						Ganti kunci
					</button>
				</div>
			{/if}
		</section>
	</div>
</main>
