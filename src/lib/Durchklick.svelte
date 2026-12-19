<script lang="ts">
	// Durchklick-Modus: offene Gewinnspiele nacheinander abarbeiten.
	// Jeder Knopf, der das naechste Gewinnspiel oeffnet, ist ein echter Tipp,
	// sonst blockiert der Browser das neue Fenster.
	import { store } from './store.svelte.ts';
	import { heute, ERLEDIGT_LABEL } from './model.ts';
	import MeineDaten from './MeineDaten.svelte';

	type Zaehler = { erledigt: number; uebersprungen: number; ignoriert: number };
	let {
		ids,
		start,
		onEnde
	}: { ids: string[]; start?: { pos: number; geoeffnet: boolean; zaehler: Zaehler }; onEnde: () => void } = $props();

	const SPEICHER = 'gewinn-durchklick-v1';
	// svelte-ignore state_referenced_locally
	let pos = $state(start?.pos ?? 0);
	// svelte-ignore state_referenced_locally
	let geoeffnet = $state(start?.geoeffnet ?? false);
	// svelte-ignore state_referenced_locally
	let zaehler = $state<Zaehler>(start?.zaehler ?? { erledigt: 0, uebersprungen: 0, ignoriert: 0 });
	let kopiert = $state(false);
	let datenOffen = $state(false);

	// Stand merken, falls Android die App im Hintergrund beendet
	$effect(() => {
		try {
			localStorage.setItem(SPEICHER, JSON.stringify({ tag: heute(), ids, pos, geoeffnet, zaehler }));
		} catch {
			/* egal */
		}
	});

	let aktuell = $derived(store.liste.find((g) => g.id === ids[pos]) ?? null);
	let fertig = $derived(pos >= ids.length);

	function oeffnen() {
		const g = aktuell;
		if (!g?.link) return;
		if (g.alias) {
			navigator.clipboard?.writeText(g.alias).then(
				() => {
					kopiert = true;
					setTimeout(() => (kopiert = false), 2000);
				},
				() => {}
			);
		}
		// Keine Rueckfrage "Teilgenommen?" im Durchklick-Modus, das erledigen die Knoepfe hier
		store.geoeffnet = null;
		geoeffnet = true;
		window.open(g.link, '_blank', 'noopener');
	}

	function weiter(aktion: 'erledigt' | 'uebersprungen' | 'ignoriert', naechstesOeffnen: boolean) {
		const g = aktuell;
		if (g && aktion === 'erledigt') store.aendern(g.id, { status: 'teilgenommen', zuletzt_teilgenommen: heute() });
		if (g && aktion === 'ignoriert') store.aendern(g.id, { status: 'ignoriert' });
		zaehler[aktion]++;
		pos++;
		geoeffnet = false;
		if (naechstesOeffnen && pos < ids.length) oeffnen();
	}

	function beenden() {
		try {
			localStorage.removeItem(SPEICHER);
		} catch {
			/* egal */
		}
		onEnde();
	}
</script>

<div class="durchklick" role="dialog" aria-label="Durchklick-Modus">
	{#if fertig}
		<p class="titel">Fertig! 🎉</p>
		<p class="info">
			{zaehler.erledigt} erledigt{#if zaehler.uebersprungen}, {zaehler.uebersprungen} übersprungen{/if}{#if zaehler.ignoriert}, {zaehler.ignoriert} ignoriert{/if}.
		</p>
		<button class="btn primaer" onclick={beenden}>Schließen</button>
	{:else if aktuell}
		<div class="kopf">
			<span class="zaehl">{pos + 1} / {ids.length}</span>
			<span>
				<button class="x daten" onclick={() => (datenOffen = true)}>👤 Meine Daten</button>
				<button class="x" onclick={beenden} aria-label="Durchklick beenden">Beenden</button>
			</span>
		</div>
		<p class="titel">{aktuell.titel}</p>
		<p class="info">
			{aktuell.veranstalter}{#if aktuell.alias} · <span class="alias">{aktuell.alias}</span>{#if kopiert} <span class="ok">kopiert</span>{/if}{/if}
		</p>
		{#if aktuell.notiz}<p class="notiz">{aktuell.notiz}</p>{/if}

		{#if !geoeffnet}
			<button class="btn primaer gross" onclick={oeffnen}>Öffnen ↗</button>
			<div class="reihe">
				<button class="btn" onclick={() => weiter('uebersprungen', false)}>Überspringen</button>
				<button class="btn" onclick={() => weiter('ignoriert', false)}>Ignorieren</button>
			</div>
		{:else}
			<button class="btn primaer gross" onclick={() => weiter('erledigt', true)}>
				✓ {ERLEDIGT_LABEL[aktuell.rhythmus]}{pos + 1 < ids.length ? ', nächstes ↗' : ''}
			</button>
			<div class="reihe">
				<button class="btn" onclick={() => weiter('uebersprungen', true)}>Noch nicht, weiter</button>
				<button class="btn" onclick={oeffnen}>Nochmal öffnen</button>
			</div>
		{/if}
	{:else}
		<!-- Eintrag inzwischen geloescht: einfach weiter -->
		<button class="btn primaer" onclick={() => weiter('uebersprungen', false)}>Weiter</button>
	{/if}
</div>
{#if datenOffen}
	<MeineDaten alias={aktuell?.alias ?? null} onClose={() => (datenOffen = false)} />
{/if}

<style>
	.durchklick {
		position: fixed;
		left: 12px;
		right: 12px;
		bottom: calc(12px + env(safe-area-inset-bottom));
		max-width: 616px;
		margin: 0 auto;
		z-index: 25;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 16px;
		padding: 14px;
		box-shadow: 0 8px 30px rgb(0 0 0 / 0.3);
		display: grid;
		gap: 10px;
	}
	.kopf {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.zaehl {
		font-size: 0.85rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.x {
		background: none;
		border: 0;
		color: var(--muted);
		font: inherit;
		font-size: 0.85rem;
		padding: 4px;
	}
	.x.daten {
		color: var(--accent);
		font-weight: 600;
		margin-right: 8px;
	}
	.titel {
		margin: 0;
		font-weight: 600;
		font-size: 1.05rem;
	}
	.info {
		margin: 0;
		color: var(--muted);
		font-size: 0.9rem;
		overflow-wrap: anywhere;
	}
	.alias {
		font-family: ui-monospace, monospace;
		font-size: 0.85rem;
	}
	.ok {
		color: var(--accent);
		font-weight: 600;
	}
	.notiz {
		margin: 0;
		font-size: 0.85rem;
		background: var(--surface-2);
		border-radius: 10px;
		padding: 8px 10px;
		max-height: 5.5em;
		overflow: auto;
	}
	.gross {
		width: 100%;
		min-height: 48px;
		font-size: 1rem;
	}
	.reihe {
		display: flex;
		gap: 8px;
	}
	.reihe .btn {
		flex: 1;
	}
</style>
