<script lang="ts">
	import { formatDatum } from './model.ts';
	import { store } from './store.svelte.ts';

	const OK_KEY = 'gewinn-spam-ok-v1';
	let offen = $state(false);
	let ok = $state<string[]>(lesen());

	function lesen(): string[] {
		try {
			return JSON.parse(localStorage.getItem(OK_KEY) ?? '[]');
		} catch {
			return [];
		}
	}
	function passtDoch(alias: string, domain: string) {
		ok = [...ok, `${alias}|${domain}`];
		try {
			localStorage.setItem(OK_KEY, JSON.stringify(ok));
		} catch {
			/* egal */
		}
	}

	interface Gruppe {
		alias: string;
		veranstalter: string;
		anzahl: number;
		domains: { domain: string; anzahl: number; name: string }[];
		betreffe: { betreff: string; datum: string | null; domain: string }[];
		gesperrt: boolean;
	}

	let gruppen = $derived.by(() => {
		const map = new Map<string, Gruppe>();
		const neu = (alias: string): Gruppe => {
			const g = store.liste.find((x) => x.alias?.toLowerCase() === alias);
			return { alias, veranstalter: g?.veranstalter ?? '', anzahl: 0, domains: [], betreffe: [], gesperrt: store.gesperrt.includes(alias) };
		};
		// Wer gleich nach der Teilnahme schreibt (Bestaetigung, Willkommensmail), ist der Veranstalter
		// oder sein Versanddienst. Weitergegebene Adressen bekommen erst spaeter Post.
		const ersteMail = new Map<string, string>();
		for (const p of store.aliasPost) {
			const k = `${p.alias}|${p.domain ?? '?'}`;
			const t = p.empfangen_am ?? '';
			if (t && (!ersteMail.has(k) || t < ersteMail.get(k)!)) ersteMail.set(k, t);
		}
		const direktNachTeilnahme = (alias: string, domain: string) => {
			const erste = ersteMail.get(`${alias}|${domain}`);
			if (!erste) return false;
			return store.liste.some((g) => {
				if (g.alias?.toLowerCase() !== alias || !g.zuletzt_teilgenommen) return false;
				const tage = (new Date(erste).getTime() - new Date(g.zuletzt_teilgenommen).getTime()) / 86400000;
				return tage >= -1 && tage <= 2;
			});
		};
		for (const p of store.aliasPost) {
			const domain = p.domain ?? '?';
			if (ok.includes(`${p.alias}|${domain}`) || direktNachTeilnahme(p.alias, domain)) continue;
			const gr = map.get(p.alias) ?? neu(p.alias);
			map.set(p.alias, gr);
			gr.anzahl++;
			const d = gr.domains.find((x) => x.domain === domain);
			if (d) d.anzahl++;
			else gr.domains.push({ domain, anzahl: 1, name: p.absender_name ?? '' });
			if (gr.betreffe.length < 3) gr.betreffe.push({ betreff: p.betreff ?? '(ohne Betreff)', datum: p.empfangen_am, domain });
		}
		for (const a of store.gesperrt) if (!map.has(a)) map.set(a, neu(a));
		return [...map.values()].sort((a, b) => Number(a.gesperrt) - Number(b.gesperrt) || b.anzahl - a.anzahl);
	});
	let auffaellig = $derived(gruppen.filter((g) => !g.gesperrt).length);
</script>

{#if gruppen.length}
	<section class="spam">
		<button class="kopf" onclick={() => (offen = !offen)} aria-expanded={offen}>
			<span>
				🕵️ Spam-Melder:
				{#if auffaellig}{auffaellig} Alias{auffaellig === 1 ? '' : 'se'} bekomm{auffaellig === 1 ? 't' : 'en'} fremde Mails{:else}alles gesperrt{/if}
			</span>
			<span class="pfeil">{offen ? '▲' : '▼'}</span>
		</button>
		{#if offen}
			<p class="hilfe">
				Diese Mails kamen an einen Alias, aber nicht vom Veranstalter. Die Adresse wurde also vermutlich weitergegeben.
				Gesperrte Aliasse landen künftig im Ordner „Gesperrt“ statt im Posteingang. Ist ein Absender doch in Ordnung
				(z. B. Mutterfirma), tippe auf „passt“.
			</p>
			<ul>
				{#each gruppen as g (g.alias)}
					<li class:aus={g.gesperrt}>
						<div class="zeile">
							<div class="info">
								<strong>{g.alias}</strong>
								<span>
									{g.veranstalter ? `Gewinnspiel: ${g.veranstalter}` : ''}{#if g.anzahl}{g.veranstalter ? ' · ' : ''}{g.anzahl} fremde Mail{g.anzahl === 1 ? '' : 's'}{/if}
								</span>
							</div>
							<button class="btn klein" class:primaer={!g.gesperrt} onclick={() => store.aliasSperren(g.alias, !g.gesperrt)}>
								{g.gesperrt ? 'Entsperren' : '🚫 Sperren'}
							</button>
						</div>
						{#if g.domains.length}
							<div class="domains">
								{#each g.domains as d (d.domain)}
									<span class="domain">
										{d.name && d.name.length < 30 ? d.name : d.domain} ({d.anzahl})
										<button class="passt" onclick={() => passtDoch(g.alias, d.domain)} title="Absender ist in Ordnung">✓ passt</button>
									</span>
								{/each}
							</div>
							<ul class="betreffe">
								{#each g.betreffe as b, i (i)}
									<li>{b.datum ? formatDatum(b.datum.slice(0, 10)) + ': ' : ''}{b.betreff}</li>
								{/each}
							</ul>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	.spam {
		border: 1px solid var(--line);
		background: var(--surface);
		border-radius: var(--radius);
		margin-bottom: 12px;
		overflow: hidden;
	}
	.kopf {
		width: 100%;
		display: flex;
		justify-content: space-between;
		align-items: center;
		border: 0;
		background: transparent;
		padding: 12px 14px;
		font-weight: 600;
		font-size: 15px;
		text-align: left;
		color: inherit;
	}
	.pfeil {
		color: var(--muted);
		font-size: 12px;
	}
	.hilfe {
		margin: 0;
		padding: 0 14px 8px;
		color: var(--muted);
		font-size: 13px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		border-top: 1px solid var(--line);
		padding: 10px 14px;
		display: grid;
		gap: 6px;
	}
	li.aus {
		opacity: 0.6;
	}
	.zeile {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.info {
		flex: 1;
		min-width: 0;
		display: grid;
	}
	.info strong {
		font-size: 14px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.info span {
		color: var(--muted);
		font-size: 13px;
	}
	.domains {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.domain {
		background: var(--warn-soft);
		color: var(--warn);
		border-radius: 999px;
		padding: 3px 4px 3px 10px;
		font-size: 13px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.passt {
		border: 0;
		border-radius: 999px;
		background: var(--surface);
		color: var(--accent);
		font-size: 12px;
		font-weight: 600;
		padding: 2px 8px;
	}
	.betreffe li {
		border: 0;
		padding: 0;
		color: var(--muted);
		font-size: 12px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		display: block;
	}
</style>
