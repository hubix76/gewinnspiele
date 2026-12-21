<script lang="ts">
	import type { Entwurf, Gewinnspiel, MailTreffer } from './model.ts';
	import { formatDatum } from './model.ts';
	import { store } from './store.svelte.ts';

	let {
		onEdit,
		onNeu
	}: { onEdit: (g: Gewinnspiel) => void; onNeu: (startwerte: Partial<Entwurf>) => void } = $props();

	const passend = (t: MailTreffer) => store.liste.find((g) => g.id === t.gewinnspiel_id) ?? null;

	/** Bestaetigungen nur fuer Gewinnspiele, bei denen du laut App teilgenommen hast */
	const teilgenommen = (g: Gewinnspiel | null) =>
		!!g && (['teilgenommen', 'gewonnen', 'verloren'].includes(g.status) || !!g.zuletzt_teilgenommen);
	let bestaetigungen = $derived(store.treffer.filter((t) => t.art === 'bestaetigung' && !t.verdacht && teilgenommen(passend(t))));
	let fremde = $derived(store.treffer.filter((t) => t.art === 'bestaetigung' && !!t.verdacht));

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
		{#each bestaetigungen as t (t.id)}
			{@const g = passend(t)}
			<article class="best">
				<p class="kopf">📩 Teilnahme noch bestätigen</p>
				<h3>{g?.titel ?? t.betreff}</h3>
				<p class="meta">
					{#if g}{t.betreff}<br />{/if}von {t.absender}{#if t.empfangen_am}{" · "}{formatDatum(t.empfangen_am.slice(0, 10))}{/if}
				</p>
				<p class="hinweis">Ohne Klick auf den Bestätigungslink zählt die Teilnahme meist nicht.</p>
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
				<div class="knoepfe">
					<button class="btn klein" onclick={() => store.trefferErledigt(t.id)}>Kein Gewinn</button>
					<button class="btn klein primaer" onclick={() => gewonnen(t)}>Gewonnen!</button>
				</div>
			</article>
		{/each}
	</section>
{/if}

<style>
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
	.knoepfe {
		display: flex;
		gap: 8px;
		margin-top: 4px;
	}
	.knoepfe .btn {
		flex: 1;
	}
</style>
