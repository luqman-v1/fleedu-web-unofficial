<script lang="ts">
	import { goto } from '$app/navigation';
	import { tick } from 'svelte';
	import { errorMessageOf } from '$lib/guards';
	import Icon from '$lib/components/Icon.svelte';

	let step = $state<'phone' | 'otp'>('phone');
	let phone = $state('');
	let otp = $state('');
	let busy = $state(false);
	let error = $state('');
	let notice = $state('');
	let cooldown = $state(0);
	let deadline = $state(0);
	let otpInput = $state<HTMLInputElement>();

	$effect(() => {
		if (deadline === 0) return;
		const timer = setInterval(() => {
			const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
			cooldown = remaining;
			if (remaining === 0) clearInterval(timer);
		}, 250);
		return () => clearInterval(timer);
	});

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

	async function sendOtp(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		error = '';
		notice = '';
		if (phone.trim().length < 8) {
			error = 'Nomor HP belum lengkap.';
			return;
		}
		busy = true;
		try {
			await postJson('/api/auth/request-otp', { phone_number: phone });
			step = 'otp';
			cooldown = 60;
			deadline = Date.now() + 60_000;
			await tick();
			otpInput?.focus();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Gagal mengirim kode OTP.';
		} finally {
			busy = false;
		}
	}

	async function resendOtp() {
		if (busy || cooldown > 0) return;
		error = '';
		notice = '';
		busy = true;
		try {
			await postJson('/api/auth/request-otp', { phone_number: phone });
			cooldown = 60;
			deadline = Date.now() + 60_000;
			notice = 'Kode OTP baru sudah dikirim.';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Gagal mengirim ulang kode OTP.';
		} finally {
			busy = false;
		}
	}

	async function verify(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		error = '';
		notice = '';
		if (otp.length < 4) {
			error = 'Kode OTP belum lengkap.';
			return;
		}
		busy = true;
		try {
			await postJson('/api/auth/verify-otp', { phone_number: phone, otp });
			await goto('/', { invalidateAll: true });
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Kode OTP tidak valid.';
		} finally {
			busy = false;
		}
	}

	function changeNumber() {
		step = 'phone';
		otp = '';
		error = '';
		notice = '';
		cooldown = 0;
		deadline = 0;
	}
</script>

<svelte:head>
	<title>Masuk · Fleedu Web</title>
	<meta name="theme-color" content="#FBF8FF" />
</svelte:head>

<main class="auth-page">
	<div class="auth-shell">
		<div class="auth-brand">
			<span class="brand-mark" aria-hidden="true">F</span>
			<div class="auth-brand__copy">
				<strong>Fleedu</strong>
			</div>
		</div>

		<section class="auth-card" aria-labelledby="auth-title">
			{#if step === 'phone'}
				<h1 id="auth-title">Masuk sebagai orang tua</h1>
				<p class="auth-lead">
					Masukkan nomor HP yang terdaftar di sekolah. Kode OTP dikirim ke nomor ini.
				</p>

				<form class="auth-form" onsubmit={sendOtp}>
					<div>
						<div class="field">
							<input
								id="phone"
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
							<label for="phone">Nomor HP</label>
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
						{busy ? 'Mengirim…' : 'Kirim kode OTP'}
					</button>
				</form>
			{:else}
				<h1 id="auth-title">Masukkan kode OTP</h1>
				<p class="auth-lead">
					Kode dikirim ke <strong>{phone}</strong>. Periksa SMS atau WhatsApp.
				</p>

				<form class="auth-form" onsubmit={verify}>
					<div>
						<div class="field otp">
							<input
								id="otp"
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
							<label for="otp">Kode OTP</label>
						</div>
						<p class="field-hint">6 digit dari SMS atau WhatsApp.</p>
					</div>

					{#if error}
						<div class="auth-error" role="alert">
							<Icon name="error" size={18} />
							<span>{error}</span>
						</div>
					{/if}
					{#if notice}
						<div class="auth-notice" role="status">{notice}</div>
					{/if}

					<button class="filled-button" type="submit" disabled={busy || otp.length < 4}>
						{busy ? 'Memverifikasi…' : 'Masuk'}
					</button>
				</form>

				<div class="auth-links">
					<button class="text-button" type="button" onclick={resendOtp} disabled={busy || cooldown > 0}>
						{cooldown > 0 ? `Kirim ulang dalam ${cooldown} dtk` : 'Kirim ulang kode'}
					</button>
					<button class="text-button" type="button" onclick={changeNumber} disabled={busy}>
						Ganti nomor
					</button>
				</div>
			{/if}

		</section>
	</div>
</main>
