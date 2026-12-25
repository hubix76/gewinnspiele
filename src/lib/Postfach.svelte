<script lang="ts">
	import type { Entwurf, Gewinnspiel, MailTreffer } from './model.ts';
	import { formatDatum } from './model.ts';
	import { store } from './store.svelte.ts';
	import MailAnsicht from './MailAnsicht.svelte';

	let {
		onEdit,
		onNeu
	}: { onEdit: (g: Gewinnspiel) => void; onNeu: (startwerte: Partial<Entwurf>) => void } = $props();

	/** Mail, die gerade im Fenster angezeigt wird */
	let offen = $state<MailTreffer | null>(null);

	const passend = (t: MailTreffer) => store.liste.find((g) => g.id === t.gewinnspiel_id) ?? null;

	/** Bestaetigungen nur fuer Gewinnspiele, bei denen du laut App teilgenommen hast */
	const teilgenommen = (g: Gewinnspiel | null) =>
		!!g && (['teilgenommen', 'gewonnen', 'verloren'].includes(g.status) || !!g.zuletzt_teilgenommen);
	let bestaetigungen = $derived(store.treffer.filter((t) => t.art === 'bestaetigung' && !t.verdacht && teilgenommen(passend(t))));
	let fremde = $derived(store.treffer.filter((t) => t.art === 'bestaetigung' && !!t.verdacht));

	// Nacheinander bestaetigen: Reihenfolge beim Start festhalten, dann eine nach der anderen
	let reihe = $state<string[] | null>(null);
	let pos = $state(0);
	let erledigtZahl = $state(0);
	let aktuell = $derived(reihe ? (store.treffer.find((t) => t.id === reihe![pos]) ?? null) : null);

	function reiheStarten() {
		reihe = bestaetigungen.map((t) => t.id);
		pos = 0;
		erledigtZahl = 0;
	}
	function weiter() {
		pos++;
		// schon anderswo erledigte ueberspringen
		while (reihe && pos < reihe.length && !store.treffer.some((t) => t.id === reihe![pos])) pos++;
	}
	function bestaetigen(t: MailTreffer) {
		if (t.link) window.open(t.link, '_blank', 'noopener');
		store.trefferErledigt(t.id);
		erledigtZahl++;
		weiter();
	}

	async function gewonnen(t: MailTreffer) {
		const g = passend(t);
		await store.trefferErledigt(t.id);
		if (g) {
			await store.aendern(g.id, { status: 'gewonnen', gewinn_schritt: 'benachrichtigt' });
			const neu = store.liste.find((x) => x.id === g.id);
			if (neu) onEdit(neu);
		} else {
			onNeu({
				titel: t.betreff ?? 'Gewinn',
				veranstalter: t.absender?.split('@')[1] ?? '',
				alias: t.empfaenger,
				status: 'gewonnen',
				gewinn_schritt: 'benachrichtigt'
			});
		}
	}
</script>

{#if bestaetigungen.length || fremde.length || store.treffer.some((t) => t.art !== 'bestaetigung')}
	<section class="postfach" aria-label="Postfach">
		{#each fremde as t (t.id)}
			<article class="verdacht">
				<p class="kopf">⚠️ Fremde Firma schreibt an deinen Alias</p>
				<h3>{t.betreff}</h3>
				<p class="meta">
					von {t.absender}{#if t.empfangen_am}{" · "}{formatDatum(t.empfangen_am.slice(0, 10))}{/if}
					{#if t.empfaenger}<br />an {t.empfaenger}{/if}
				</p>
				<p class="warnung">{t.verdacht}</p>
				{#if t.text}<button class="btn klein mail" onclick={() => (offen = t)}>✉️ Mail anzeigen</button>{/if}
				<div class="knoepfe">
					<button class="btn klein" onclick={() => store.trefferErledigt(t.id)}>Verstanden</button>
					{#if t.link}
						<button
							class="btn klein"
							onclick={() => {
								if (!confirm(`Trotzdem bestätigen? Damit meldest du ${t.empfaenger ?? 'deinen Alias'} bei ${t.absender?.split('@')[1] ?? 'dieser Firma'} an.`)) return;
								window.open(t.link!, '_blank', 'noopener');
								store.trefferErledigt(t.id);
							}}>Trotzdem bestätigen ↗</button>
					{/if}
				</div>
			</article>
		{/each}
		{#if bestaetigungen.length >= 2 && !reihe}
			<button class="btn primaer reihe-start" onclick={reiheStarten}>▶ Alle {bestaetigungen.length} Bestätigungen nacheinander</button>
		{/if}
		{#each bestaetigungen as t (t.id)}
			{@const g = passend(t)}
			<article class="best">
				<p class="kopf">📩 Teilnahme noch bestätigen</p>
				<h3>{g?.titel ?? t.betreff}</h3>
				<p class="meta">
					{#if g}{t.betreff}<br />{/if}von {t.absender}{#if t.empfangen_am}{" · "}{formatDatum(t.empfangen_am.slice(0, 10))}{/if}
				</p>
				<p class="hinweis">Ohne Klick auf den Bestätigungslink zählt die Teilnahme meist nicht.</p>
				{#if t.text}<button class="btn klein mail" onclick={() => (offen = t)}>✉️ Mail anzeigen</button>{/if}
				<div class="knoepfe">
					<button class="btn klein" onclick={() => store.trefferErledigt(t.id)}>Erledigt</button>
					{#if t.link}
						<button class="btn klein primaer" onclick={() => { window.open(t.link!, '_blank', 'noopener'); store.trefferErledigt(t.id); }}>Jetzt bestätigen ↗</button>
					{:else}
						<span class="ohne">Link in der Mail an {t.empfaenger} öffnen</span>
					{/if}
				</div>
			</article>
		{/each}
		{#each store.treffer.filter((t) => t.art !== 'bestaetigung') as t (t.id)}
			{@const g = passend(t)}
			<article class:verdacht={t.verdacht}>
				<p class="kopf">
					{t.verdacht ? '⚠️ Vorsicht, möglicher Fake-Gewinn' : '🏆 Mögliche Gewinnbenachrichtigung'}
				</p>
				<h3>{t.betreff}</h3>
				<p class="meta">
					von {t.absender}{#if t.empfangen_am}{" · "}{formatDatum(t.empfangen_am.slice(0, 10))}{/if}
					{#if t.empfaenger}<br />an {t.empfaenger}{/if}
				</p>
				{#if g}<p class="passt">Passt zu: <strong>{g.titel}</strong></p>{/if}
				{#if t.verdacht}<p class="warnung">{t.verdacht}. Keine Daten oder Zahlungen schicken, bevor du den Absender geprüft hast.</p>{/if}
				{#if t.auszug}<p class="auszug">{t.auszug}</p>{/if}
				{#if t.text}<button class="btn klein mail" onclick={() => (offen = t)}>✉️ Mail anzeigen</button>{/if}
				<div class="knoepfe">
					<button class="btn klein" onclick={() => store.trefferErledigt(t.id)}>Kein Gewinn</button>
					<button class="btn klein primaer" onclick={() => gewonnen(t)}>Gewonnen!</button>
				</div>
			</article>
		{/each}
	</section>
{/if}

{#if offen}<MailAnsicht mail={offen} onZu={() => (offen = null)} />{/if}

{#if reihe}
	<div class="durch" role="dialog" aria-label="Bestätigungen nacheinander">
		<div class="dkopf">
			<span class="zaehl">{Math.min(pos + 1, reihe.length)} von {reihe.length}{#if erledigtZahl} · ✓ {erledigtZahl} bestätigt{/if}</span>
			<button class="x" onclick={() => (reihe = null)}>Beenden</button>
		</div>
		{#if aktuell}
			{@const g = passend(aktuell)}
			<p class="dtitel">{g?.titel ?? aktuell.betreff}</p>
			<p class="dinfo">{aktuell.betreff}<br />von {aktuell.absender}{#if aktuell.empfangen_am}{" · "}{formatDatum(aktuell.empfangen_am.slice(0, 10))}{/if}</p>
			{#if aktuell.link}
				<button class="btn primaer gross" onclick={() => bestaetigen(aktuell!)}>Bestätigen ↗{pos + 1 < reihe.length ? ', dann nächste' : ''}</button>
			{:else}
				<p class="dinfo">Kein Link gespeichert: Mail an {aktuell.empfaenger} im Postfach öffnen.</p>
				<button class="btn primaer gross" onclick={() => bestaetigen(aktuell!)}>✓ Erledigt, nächste</button>
			{/if}
			<div class="dreihe">
				<button class="btn klein" onclick={weiter}>Überspringen</button>
			</div>
		{:else}
			<p class="dtitel">🎉 Fertig! {erledigtZahl} bestätigt.</p>
			<button class="btn primaer gross" onclick={() => (reihe = null)}>Schließen</button>
		{/if}
	</div>
{/if}

<style>
	.reihe-start {
		width: 100%;
		min-height: 46px;
		margin-bottom: 10px;
	}
	.durch {
		position: fixed;
		left: 12px;
		right: 12px;
		bottom: calc(12px + env(safe-area-inset-bottom));
		max-width: 616px;
		margin: 0 auto;
		z-index: 25;
		background: var(--surface);
		border: 2px solid var(--accent);
		border-radius: 16px;
		padding: 14px;
		box-shadow: 0 8px 30px rgb(0 0 0 / 0.3);
		display: grid;
		gap: 10px;
	}
	.dkopf {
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
	.dtitel {
		margin: 0;
		font-weight: 600;
		font-size: 1.05rem;
	}
	.dinfo {
		margin: 0;
		color: var(--muted);
		font-size: 0.9rem;
		overflow-wrap: anywhere;
	}
	.gross {
		width: 100%;
		min-height: 48px;
		font-size: 1rem;
	}
	.dreihe {
		display: flex;
		justify-content: center;
	}
	.postfach {
		display: grid;
		gap: 10px;
		margin-bottom: 14px;
	}
	article {
		border: 2px solid var(--gold);
		background: var(--gold-soft);
		border-radius: var(--radius);
		padding: 12px 14px;
		display: grid;
		gap: 6px;
	}
	article.best {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.best .kopf {
		color: var(--accent);
	}
	.hinweis {
		margin: 0;
		font-size: 13px;
	}
	.ohne {
		flex: 1;
		font-size: 13px;
		color: var(--muted);
		align-self: center;
	}
	article.verdacht {
		border-color: var(--danger);
		background: var(--danger-soft);
	}
	.kopf {
		margin: 0;
		font-size: 13px;
		font-weight: 700;
		color: var(--gold);
	}
	.verdacht .kopf,
	.warnung {
		color: var(--danger);
	}
	h3 {
		margin: 0;
		font-size: 16px;
	}
	.meta,
	.passt,
	.warnung,
	.auszug {
		margin: 0;
		font-size: 13px;
	}
	.meta {
		color: var(--muted);
		word-break: break-all;
	}
	.auszug {
		color: var(--muted);
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.mail {
		justify-self: start;
	}
	.knoepfe {
		display: flex;
		gap: 8px;
		margin-top: 4px;
	}
	.knoepfe .btn {
		flex: 1;
	}
</style>
