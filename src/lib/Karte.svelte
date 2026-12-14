<script lang="ts">
	import type { Gewinnspiel } from './model.ts';
	import {
		ART_LABEL,
		KATEGORIE_LABEL,
		RHYTHMUS_LABEL,
		STATUS_LABEL,
		effektiverStatus,
		formatDatum,
		formatEuro,
		heute,
		heuteFaellig,
		tageBis
	} from './model.ts';
	import { store } from './store.svelte.ts';

	let { g, onEdit }: { g: Gewinnspiel; onEdit: (g: Gewinnspiel) => void } = $props();

	let status = $derived(effektiverStatus(g));
	let tage = $derived(tageBis(g.einsendeschluss));
	let faellig = $derived(heuteFaellig(g));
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

<article class:inaktiv={status === 'abgelaufen' || status === 'ignoriert' || status === 'verloren'} class:gewonnen={status === 'gewonnen'}>
	<header>
		<div class="kopf">
			<h3>{g.titel}</h3>
			<p class="veranstalter">{g.veranstalter}</p>
		</div>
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
		<span class="tag frist {fristKlasse}">{fristText}</span>
		{#if status !== 'neu'}<span class="tag status-{status}">{STATUS_LABEL[status]}</span>{/if}
		{#if faellig}<span class="tag faellig">heute fällig</span>{/if}
		{#if g.rhythmus !== 'einmalig'}<span class="tag">{RHYTHMUS_LABEL[g.rhythmus]}</span>{/if}
		<span class="tag">{KATEGORIE_LABEL[g.kategorie]}</span>
		<span class="tag">{ART_LABEL[g.art]}</span>
		{#if g.werbung_pflicht}<span class="tag werbung">Werbeeinwilligung</span>{/if}
	</div>

	{#if g.alias}
		<button class="alias" onclick={kopieren}>
			<span class="alias-text">{g.alias}</span>
			<span class="alias-aktion">{kopiert ? '✓ kopiert' : 'kopieren'}</span>
		</button>
	{/if}

	{#if status === 'neu' || status === 'teilgenommen'}
		<div class="aktionen">
			{#if g.link}
				<button class="btn klein" onclick={teilnehmen}>{hinweis ? '✓ Alias kopiert' : 'Teilnehmen ↗'}</button>
			{/if}
			{#if status === 'neu' || faellig}
				<button class="btn klein primaer" onclick={erledigt}>
					{g.rhythmus === 'einmalig' ? 'Erledigt' : 'Heute erledigt'}
				</button>
			{/if}
			{#if status === 'teilgenommen'}
				<button class="btn klein" onclick={() => store.aendern(g.id, { status: 'gewonnen' })}>🏆 Gewonnen</button>
			{/if}
		</div>
	{/if}
</article>

<style>
	article {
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
