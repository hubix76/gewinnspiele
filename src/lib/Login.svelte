<script lang="ts">
	import { supabase } from './supabase.ts';
	import { demoModus } from './store.svelte.ts';

	let { onDemo }: { onDemo: () => void } = $props();

	let email = $state('');
	let passwort = $state('');
	let fehler = $state<string | null>(null);
	let sendet = $state(false);

	async function anmelden(e: SubmitEvent) {
		e.preventDefault();
		fehler = null;
		if (demoModus) {
			onDemo();
			return;
		}
		sendet = true;
		const { error } = await supabase.auth.signInWithPassword({ email, password: passwort });
		sendet = false;
		if (error) fehler = 'Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.';
	}
</script>

<main>
	<div class="karte">
		<div class="logo" aria-hidden="true">🎁</div>
		<h1>Gewinnspiele</h1>
		<p class="sub">Bitte anmelden</p>

		{#if demoModus}
			<p class="hinweis">Demo-Modus: Supabase ist noch nicht verbunden. Beliebige Eingabe genügt, Daten bleiben nur in diesem Browser.</p>
		{/if}

		<form onsubmit={anmelden}>
			<label class="feld">
				E-Mail
				<input type="email" bind:value={email} autocomplete="username" required={!demoModus} inputmode="email" />
			</label>
			<label class="feld">
				Passwort
				<input type="password" bind:value={passwort} autocomplete="current-password" required={!demoModus} />
			</label>
			{#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
			<button class="btn primaer" type="submit" disabled={sendet}>
				{sendet ? 'Anmelden …' : 'Anmelden'}
			</button>
		</form>
	</div>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 24px 16px;
	}
	.karte {
		width: 100%;
		max-width: 380px;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 20px;
		padding: 28px 22px;
		box-shadow: var(--shadow);
	}
	.logo {
		font-size: 40px;
	}
	h1 {
		margin: 8px 0 2px;
		font-size: 26px;
	}
	.sub {
		margin: 0 0 20px;
		color: var(--muted);
	}
	form {
		display: grid;
		gap: 14px;
	}
	.hinweis {
		font-size: 14px;
		background: var(--warn-soft);
		color: var(--warn);
		padding: 10px 12px;
		border-radius: 10px;
		margin: 0 0 16px;
	}
	.fehler {
		color: var(--danger);
		margin: 0;
		font-size: 14px;
	}
	button {
		width: 100%;
		margin-top: 4px;
	}
</style>
