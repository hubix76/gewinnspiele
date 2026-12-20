<script lang="ts">
	import type { Gewinnspiel } from './model.ts';
	import {
		ART_LABEL,
		KATEGORIE_LABEL,
		RHYTHMUS_LABEL,
		ERLEDIGT_LABEL,
		STATUS_LABEL,
		effektiverStatus,
		formatDatum,
		formatEuro,
		GEWINN_SCHRITTE,
		ziehungLaeuft,
		gewinnAntwortOffen,
		heute,
		heuteFaellig,
		tageBis
	} from './model.ts';
	import { store } from './store.svelte.ts';

	/** Gewinnspiel teilen: Teilen-Menue des Handys (mit WhatsApp), sonst direkt WhatsApp */
	async function teilen() {
		const zeilen = [
			`🎁 ${g.titel}`,
			g.preis ? `Zu gewinnen: ${g.preis}` : '',
			g.einsendeschluss ? `Mitmachen bis ${formatDatum(g.einsendeschluss)}` : '',
			g.link ?? ''
		].filter(Boolean);
		const text = zeilen.join('\n');
		if (navigator.share) {
			try {
				await navigator.share({ title: g.titel, text });
				return;
			} catch (e) {
				if ((e as Error).name === 'AbortError') return;
			}
		}
		window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
	}

	let {
		g,
		onEdit,
		onWisch
	}: {
		g: Gewinnspiel;
		onEdit: (g: Gewinnspiel) => void;
		onWisch?: (g: Gewinnspiel, aktion: 'erledigt' | 'ignoriert') => void;
	} = $props();

	// ---------- Wischen: rechts = erledigt, links = ignorieren ----------
	let dx = $state(0);
	let ziehen = $state(false);
	let wegfliegen = $state<0 | 1 | -1>(0);
	let breite = 1;
	let start: { x: number; y: number; id: number } | null = null;
	let richtungFest: 'h' | 'v' | null = null;

	let wischbar = $derived(['neu', 'teilgenommen'].includes(effektiverStatus(g)));
	let schwelle = $derived(Math.max(90, breite * 0.33));

	function runter(e: PointerEvent) {
		if (!wischbar || e.pointerType === 'mouse' && e.button !== 0) return;
		if ((e.target as HTMLElement).closest('button, a, input')) return;
		start = { x: e.clientX, y: e.clientY, id: e.pointerId };
		richtungFest = null;
		breite = (e.currentTarget as HTMLElement).offsetWidth;
	}

	function bewegen(e: PointerEvent) {
		if (!start || e.pointerId !== start.id) return;
		const x = e.clientX - start.x;
		const y = e.clientY - start.y;
		if (!richtungFest) {
			if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
			richtungFest = Math.abs(x) > Math.abs(y) * 1.2 ? 'h' : 'v';
			if (richtungFest === 'h') {
				(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
				ziehen = true;
			}
		}
		if (richtungFest === 'h') dx = x;
	}

	function hoch() {
		if (!start) return;
		start = null;
		if (!ziehen) return;
		ziehen = false;
		if (Math.abs(dx) >= schwelle) {
			const rechts = dx > 0;
			wegfliegen = rechts ? 1 : -1;
			dx = rechts ? breite * 1.2 : -breite * 1.2;
			setTimeout(() => {
				onWisch?.(g, rechts ? 'erledigt' : 'ignoriert');
				dx = 0;
				wegfliegen = 0;
			}, 200);
		} else {
			dx = 0;
		}
	}

	let status = $derived(effektiverStatus(g));
	let tage = $derived(tageBis(g.einsendeschluss));
	let faellig = $derived(heuteFaellig(g));
	/** Fuer den aktuellen Zeitraum schon mitgemacht (einmalig: ueberhaupt, taeglich: heute usw.) */
	let erledigtJetzt = $derived(status === 'teilgenommen' && !faellig);
	let kopiert = $state(false);

	let fristText = $derived.by(() => {
		if (tage === null) return 'ohne Frist';
		if (tage < 0) return `endete ${formatDatum(g.einsendeschluss)}`;
		if (tage === 0) return 'endet heute';
		if (tage === 1) return 'endet morgen';
		return `noch ${tage} Tage`;
	});
	let fristKlasse = $derived(tage === null || tage < 0 ? '' : tage <= 2 ? 'dringend' : tage <= 7 ? 'bald' : '');

	async function kopieren() {
		if (!g.alias) return;
		try {
			await navigator.clipboard.writeText(g.alias);
			kopiert = true;
			setTimeout(() => (kopiert = false), 1500);
		} catch {
			/* Zwischenablage nicht erlaubt */
		}
	}

	let hinweis = $state(false);

	let bestaetigungOffen = $derived(store.treffer.some((t) => t.art === 'bestaetigung' && t.gewinnspiel_id === g.id));

	let schrittIndex = $derived(GEWINN_SCHRITTE.findIndex(([k]) => k === g.gewinn_schritt));
	let antwortTage = $derived(gewinnAntwortOffen(g) ? tageBis(g.gewinn_antwort_bis ?? null) : null);

	// Aus dem Archiv zurueck: wer schon mitgemacht hatte, landet wieder bei "Teilgenommen"
	function zurueckholen() {
		store.aendern(g.id, { status: g.zuletzt_teilgenommen ? 'teilgenommen' : 'neu' });
	}

	async function gewonnen() {
		await store.aendern(g.id, { status: 'gewonnen', gewinn_schritt: 'benachrichtigt' });
		const neu = store.liste.find((x) => x.id === g.id);
		if (neu) onEdit(neu); // direkt Antwortfrist eintragen koennen
	}

	function schrittSetzen(i: number) {
		store.aendern(g.id, { gewinn_schritt: GEWINN_SCHRITTE[i][0] });
	}

	/** Alias kopieren und Gewinnspiel oeffnen, beides mit einem Tipp */
	function teilnehmen() {
		if (!g.link) return;
		if (g.alias) {
			// Kopieren starten, solange die App noch den Fokus hat
			navigator.clipboard?.writeText(g.alias).catch(() => {});
			hinweis = true;
			setTimeout(() => (hinweis = false), 2500);
		}
		store.geoeffnet = g.id;
		window.open(g.link, '_blank', 'noopener');
	}

	function erledigt() {
		store.aendern(g.id, { status: 'teilgenommen', zuletzt_teilgenommen: heute() });
	}
</script>

<div class="wisch" class:aktiv={dx !== 0}>
	<div class="hinter rechts" class:bereit={dx >= schwelle} style:opacity={dx > 0 ? Math.min(1, dx / schwelle) : 0}>
		<span>✓ {ERLEDIGT_LABEL[g.rhythmus]}</span>
	</div>
	<div class="hinter links" class:bereit={-dx >= schwelle} style:opacity={dx < 0 ? Math.min(1, -dx / schwelle) : 0}>
		<span>Ignorieren ✕</span>
	</div>
<article
	style:transform={dx ? `translateX(${dx}px) rotate(${dx / 60}deg)` : undefined}
	style:transition={ziehen ? 'none' : 'transform 0.2s ease'}
	onpointerdown={runter}
	onpointermove={bewegen}
	onpointerup={hoch}
	onpointercancel={hoch}
	class:inaktiv={status === 'abgelaufen' || status === 'ignoriert' || status === 'verloren'} class:gewonnen={status === 'gewonnen'}
	class:erledigt={erledigtJetzt} class:wieder={faellig && status === 'teilgenommen'}>
	{#if erledigtJetzt}
		<div class="stand ok">
			✓ {g.rhythmus === 'einmalig' ? 'Teilgenommen' : ERLEDIGT_LABEL[g.rhythmus]}{#if g.zuletzt_teilgenommen && g.zuletzt_teilgenommen !== heute()}<span class="am">&nbsp;am {formatDatum(g.zuletzt_teilgenommen)}</span>{/if}
		</div>
	{:else if faellig && status === 'teilgenommen'}
		<div class="stand offen">🔁 {g.rhythmus === 'monatlich' ? 'Diesen Monat' : g.rhythmus === 'woechentlich' ? 'Diese Woche' : 'Heute'} noch nicht mitgemacht</div>
	{/if}
	<header>
		<div class="kopf">
			<h3>{g.titel}</h3>
			<p class="veranstalter">{g.veranstalter}</p>
		</div>
		{#if g.link}
			<button class="mehr" onclick={teilen} aria-label="Gewinnspiel teilen">
				<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11A2.99 2.99 0 1 0 15 5c0 .24.04.47.09.7L8.04 9.81a3 3 0 1 0 0 4.38l7.12 4.16c-.05.21-.08.43-.08.65a2.92 2.92 0 1 0 2.92-2.92z"/></svg>
			</button>
		{/if}
		<button class="mehr" onclick={() => onEdit(g)} aria-label="Bearbeiten">
			<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
		</button>
	</header>

	{#if g.preis || g.wert_eur}
		<p class="preis">
			{g.preis ?? ''}
			{#if g.wert_eur}<span class="wert">{formatEuro(g.wert_eur)}</span>{/if}
		</p>
	{/if}

	<div class="tags">
		{#if ziehungLaeuft(g)}
			<span class="tag ziehung">🎲 Ziehung läuft</span>
		{:else if status !== 'gewonnen'}<span class="tag frist {fristKlasse}">{fristText}</span>{/if}
		{#if bestaetigungOffen}<span class="tag frist dringend">📩 Teilnahme bestätigen!</span>{/if}
		{#if antwortTage !== null}
			<span class="tag frist dringend">
				{antwortTage < 0 ? 'Antwortfrist vorbei!' : antwortTage === 0 ? 'Heute antworten!' : `Antworten bis ${formatDatum(g.gewinn_antwort_bis ?? null)}`}
			</span>
		{/if}
		{#if (g.anzahl_gewinne ?? 0) > 1}<span class="tag gewinne">{g.anzahl_gewinne} Gewinne</span>{/if}
		{#if status !== 'neu' && status !== 'teilgenommen'}<span class="tag status-{status}">{STATUS_LABEL[status]}</span>{/if}
		{#if g.rhythmus !== 'einmalig'}<span class="tag">{RHYTHMUS_LABEL[g.rhythmus]}</span>{/if}
		<span class="tag">{KATEGORIE_LABEL[g.kategorie]}</span>
		<span class="tag">{ART_LABEL[g.art]}</span>
		{#if g.werbung_pflicht}<span class="tag werbung">Werbeeinwilligung</span>{/if}
	</div>

	{#if status === 'gewonnen'}
		<div class="schritte" role="group" aria-label="Stand des Gewinns">
			{#each GEWINN_SCHRITTE as [k, label], i (k)}
				<button
					class="schritt"
					class:fertig={i <= schrittIndex}
					aria-pressed={i <= schrittIndex}
					onclick={() => schrittSetzen(i === schrittIndex && i > 0 ? i - 1 : i)}
				>
					<span class="punkt">{i <= schrittIndex ? '✓' : i + 1}</span>
					{label}
				</button>
			{/each}
		</div>
	{/if}

	{#if g.alias}
		<button class="alias" onclick={kopieren}>
			<span class="alias-text">{g.alias}</span>
			<span class="alias-aktion">{kopiert ? '✓ kopiert' : 'kopieren'}</span>
		</button>
	{/if}

	{#if status === 'ignoriert'}
		<div class="aktionen">
			<button class="btn klein primaer" onclick={zurueckholen}>↩ Zurückholen</button>
		</div>
	{/if}

	{#if status === 'neu' || status === 'teilgenommen'}
		<div class="aktionen">
			{#if g.link}
				<button class="btn klein" onclick={teilnehmen}>{hinweis ? '✓ Alias kopiert' : 'Teilnehmen ↗'}</button>
			{/if}
			{#if status === 'neu' || faellig}
				<button class="btn klein primaer" onclick={erledigt}>
					{ERLEDIGT_LABEL[g.rhythmus]}
				</button>
			{/if}
			{#if status === 'teilgenommen'}
				<button class="btn klein" onclick={gewonnen}>🏆 Gewonnen</button>
			{/if}
		</div>
	{/if}
</article>
</div>

<style>
	.wisch {
		position: relative;
	}
	.hinter {
		position: absolute;
		inset: 0;
		border-radius: var(--radius);
		display: flex;
		align-items: center;
		padding: 0 20px;
		font-weight: 700;
		font-size: 15px;
		pointer-events: none;
	}
	.hinter.rechts {
		background: var(--accent-soft);
		color: var(--accent);
		justify-content: flex-start;
	}
	.hinter.links {
		background: var(--surface-2);
		color: var(--muted);
		justify-content: flex-end;
	}
	.hinter.bereit.rechts {
		background: var(--accent);
		color: var(--accent-text);
	}
	.hinter.bereit.links {
		background: var(--text);
		color: var(--bg);
	}
	article {
		position: relative;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
		min-width: 0;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 14px 14px 12px;
		box-shadow: var(--shadow);
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
	}
	article.erledigt {
		border-color: var(--accent);
		border-width: 2px;
		background: linear-gradient(var(--accent-soft), var(--surface) 45%);
	}
	article.wieder {
		border-color: var(--warn);
		border-width: 2px;
	}
	.stand {
		margin: -4px 0 10px;
		padding: 6px 10px;
		border-radius: 10px;
		font-weight: 700;
		font-size: 14px;
	}
	.stand.ok {
		background: var(--accent);
		color: var(--surface);
	}
	.stand.offen {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.stand .am {
		font-weight: 500;
		opacity: 0.9;
	}
	article.inaktiv {
		opacity: 0.6;
	}
	article.gewonnen {
		border-color: var(--gold);
		background: linear-gradient(var(--gold-soft), var(--surface) 60%);
	}
	header {
		display: flex;
		gap: 8px;
		align-items: flex-start;
	}
	.kopf {
		flex: 1;
		min-width: 0;
	}
	h3 {
		margin: 0;
		font-size: 17px;
		line-height: 1.25;
	}
	.veranstalter {
		margin: 2px 0 0;
		color: var(--muted);
		font-size: 14px;
	}
	.mehr {
		border: 0;
		background: transparent;
		color: var(--muted);
		width: 40px;
		height: 40px;
		margin: -8px -8px 0 0;
		border-radius: 10px;
		display: grid;
		place-items: center;
	}
	.preis {
		margin: 0;
		font-size: 15px;
		display: flex;
		gap: 8px;
		align-items: baseline;
		flex-wrap: wrap;
	}
	.wert {
		font-weight: 700;
		color: var(--accent);
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.tag {
		font-size: 12px;
		padding: 3px 8px;
		border-radius: 6px;
		background: var(--surface-2);
		color: var(--muted);
	}
	.tag.frist.bald {
		background: var(--warn-soft);
		color: var(--warn);
		font-weight: 600;
	}
	.tag.frist.dringend {
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 600;
	}
	.tag.faellig {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
	.tag.ziehung {
		background: var(--gold-soft);
		color: var(--gold);
		font-weight: 600;
	}
	.tag.gewinne {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
	.schritte {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
	}
	.schritt {
		display: grid;
		justify-items: center;
		gap: 4px;
		padding: 8px 4px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
		font-size: 12px;
		color: var(--muted);
		line-height: 1.2;
		text-align: center;
	}
	.schritt .punkt {
		width: 24px;
		height: 24px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: var(--surface-2);
		font-weight: 700;
		font-size: 12px;
	}
	.schritt.fertig {
		border-color: var(--gold);
		color: var(--text);
	}
	.schritt.fertig .punkt {
		background: var(--gold);
		color: var(--surface);
	}
	.tag.werbung {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.tag.status-gewonnen {
		background: var(--gold-soft);
		color: var(--gold);
		font-weight: 700;
	}
	.tag.status-teilgenommen {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.alias {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		padding: 8px 10px;
		border: 1px dashed var(--line);
		border-radius: 10px;
		background: var(--bg);
		font-size: 14px;
		text-align: left;
	}
	.alias-text {
		min-width: 0;
		font-family: ui-monospace, monospace;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.alias-aktion {
		color: var(--accent);
		font-weight: 600;
		font-size: 13px;
		flex: none;
	}
	.aktionen {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.aktionen .btn {
		flex: 1 1 auto;
		white-space: nowrap;
		padding: 0 10px;
	}
</style>
