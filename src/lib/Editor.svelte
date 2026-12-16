<script lang="ts">
	import type { Entwurf, Gewinnspiel } from './model.ts';
	import { ART_LABEL, AUFWAND_LABEL, GEWINN_SCHRITTE, KATEGORIE_LABEL, RHYTHMUS_LABEL, STATUS_LABEL } from './model.ts';
	import { aliasFuer } from './alias.ts';
	import { store } from './store.svelte.ts';
	import { untrack } from 'svelte';
	import { vorschauHolen } from './vorschau-holen.ts';
	import { demoModus } from './store.svelte.ts';

	let {
		vorlage,
		startwerte = {},
		auslesen = false,
		onClose
	}: { vorlage: Gewinnspiel | null; startwerte?: Partial<Entwurf>; auslesen?: boolean; onClose: () => void } = $props();

	function leer(): Entwurf {
		return {
			titel: '',
			veranstalter: '',
			preis: null,
			wert_eur: null,
			kategorie: 'sonstiges',
			art: 'formular',
			rhythmus: 'einmalig',
			link: null,
			quelle: null,
			einsendeschluss: null,
			alias: null,
			werbung_pflicht: false,
			status: 'neu',
			zuletzt_teilgenommen: null,
			notiz: null
		};
	}

	// Kopie der Vorlage, damit Abbrechen nichts veraendert
	const start = untrack(() => vorlage);
	let e = $state<Entwurf>(start ? { ...start } : { ...leer(), ...untrack(() => startwerte) });
	let aliasManuell = $state(Boolean(start?.alias));
	let speichert = $state(false);
	let dialog: HTMLDialogElement;

	$effect(() => {
		dialog.showModal();
	});

	// ---------- Angaben aus der Gewinnspielseite auslesen ----------
	const anfang: Entwurf = { ...e };
	let liest = $state(false);
	let lesHinweis = $state<string | null>(null);

	/** Nur Felder fuellen, die noch leer sind oder seit dem Oeffnen nicht geaendert wurden */
	function frei<K extends keyof Entwurf>(k: K): boolean {
		const v = e[k];
		const leerWert = v === null || v === undefined || v === '' || (k === 'kategorie' && v === 'sonstiges') || (k === 'art' && v === 'formular') || (k === 'rhythmus' && v === 'einmalig') || (k === 'werbung_pflicht' && v === false);
		return leerWert || v === anfang[k];
	}

	async function ausLinkFuellen() {
		if (!e.link || liest) return;
		if (demoModus) {
			lesHinweis = 'Im Demo-Modus nicht verfügbar.';
			return;
		}
		liest = true;
		lesHinweis = null;
		const r = await vorschauHolen(e.link);
		liest = false;
		if ('fehler' in r) {
			lesHinweis = `Konnte die Seite nicht auslesen (${r.fehler}). Bitte von Hand ausfüllen.`;
			return;
		}
		const v = r.vorschau;
		let n = 0;
		for (const k of Object.keys(v) as (keyof typeof v)[]) {
			const wert = v[k];
			if (wert === undefined || wert === null) continue;
			if (k === 'notiz') {
				e.notiz = e.notiz ? `${e.notiz}\n${wert}` : (wert as string);
				n++;
				continue;
			}
			if (frei(k)) {
				(e as Record<string, unknown>)[k] = wert;
				n++;
			}
		}
		if (r.link && r.link !== e.link) e.link = r.link;
		lesHinweis = n ? `✨ ${n} Angaben von der Seite übernommen. Bitte kurz prüfen.` : 'Auf der Seite nichts Brauchbares gefunden.';
	}

	$effect(() => {
		if (untrack(() => auslesen && !vorlage && e.link)) untrack(ausLinkFuellen);
	});

	// Alias automatisch aus dem Veranstalter ableiten, solange er nicht von Hand geaendert wurde
	$effect(() => {
		if (!aliasManuell) e.alias = aliasFuer(e.veranstalter) || null;
	});

	$effect(() => {
		if (e.status === 'gewonnen' && !e.gewinn_schritt) e.gewinn_schritt = 'benachrichtigt';
	});

	async function speichern(ev: SubmitEvent) {
		ev.preventDefault();
		speichert = true;
		const ok = await store.speichern(e);
		speichert = false;
		if (ok) onClose();
	}

	async function loeschen() {
		if (!vorlage) return;
		if (!confirm(`„${vorlage.titel}“ wirklich löschen?`)) return;
		await store.loeschen(vorlage.id);
		onClose();
	}
</script>

<dialog bind:this={dialog} onclose={onClose} onclick={(ev) => ev.target === dialog && dialog.close()}>
	<form onsubmit={speichern}>
		<div class="kopf">
			<h2>{vorlage ? 'Bearbeiten' : 'Neues Gewinnspiel'}</h2>
			<button type="button" class="zu" onclick={() => dialog.close()} aria-label="Schließen">✕</button>
		</div>

		<div class="felder">
			<label class="feld">Link zum Gewinnspiel
				<input type="url" bind:value={e.link} placeholder="https://" inputmode="url" />
			</label>
			{#if e.link}
				<div class="auslesen">
					<button type="button" class="btn klein" onclick={ausLinkFuellen} disabled={liest}>
						{liest ? 'Lese Seite aus …' : '✨ Aus Link ausfüllen'}
					</button>
					{#if lesHinweis}<span class="les-hinweis">{lesHinweis}</span>{/if}
				</div>
			{/if}
			<label class="feld">Titel *
				<input bind:value={e.titel} required placeholder="z. B. Kaffeevollautomat gewinnen" />
			</label>
			<label class="feld">Veranstalter *
				<input bind:value={e.veranstalter} required placeholder="z. B. Firma XY" />
			</label>
			<label class="feld">E-Mail-Alias
				<input bind:value={e.alias} oninput={() => (aliasManuell = true)} inputmode="email" />
			</label>

			<div class="reihe">
				<label class="feld">Preis
					<input bind:value={e.preis} placeholder="z. B. Reise für 2" />
				</label>
				<label class="feld schmal">Wert (€)
					<input type="number" min="0" step="1" bind:value={e.wert_eur} inputmode="numeric" />
				</label>
			</div>

			<div class="reihe">
				<label class="feld">Einsendeschluss
					<input type="date" bind:value={e.einsendeschluss} />
				</label>
				<label class="feld">Rhythmus
					<select bind:value={e.rhythmus}>
						{#each Object.entries(RHYTHMUS_LABEL) as [k, v]}<option value={k}>{v}</option>{/each}
					</select>
				</label>
			</div>

			<div class="reihe">
				<label class="feld">Kategorie
					<select bind:value={e.kategorie}>
						{#each Object.entries(KATEGORIE_LABEL) as [k, v]}<option value={k}>{v}</option>{/each}
					</select>
				</label>
				<label class="feld">Teilnahme per
					<select bind:value={e.art}>
						{#each Object.entries(ART_LABEL) as [k, v]}<option value={k}>{v}</option>{/each}
					</select>
				</label>
			</div>

			<div class="reihe">
				<label class="feld">Anzahl Gewinne
					<input type="number" min="1" step="1" bind:value={e.anzahl_gewinne} inputmode="numeric" placeholder="1" />
				</label>
				<label class="feld">Aufwand
					<select bind:value={e.aufwand}>
						<option value={null}>Automatisch</option>
						{#each Object.entries(AUFWAND_LABEL) as [k, v]}<option value={k}>{v}</option>{/each}
					</select>
				</label>
			</div>

			<label class="check">
				<input type="checkbox" bind:checked={e.werbung_pflicht} />
				Werbeeinwilligung ist Pflicht
			</label>

			<div class="reihe">
				<label class="feld">Status
					<select bind:value={e.status}>
						{#each Object.entries(STATUS_LABEL) as [k, v]}<option value={k}>{v}</option>{/each}
					</select>
				</label>
				<label class="feld">Gefunden bei
					<input bind:value={e.quelle} placeholder="z. B. Schnäppchenfuchs" />
				</label>
			</div>

			{#if e.status === 'gewonnen'}
				<div class="gewinn">
					<h3>🏆 Gewinn</h3>
					<div class="reihe">
						<label class="feld">Stand
							<select bind:value={e.gewinn_schritt}>
								{#each GEWINN_SCHRITTE as [k, v]}<option value={k}>{v}</option>{/each}
							</select>
						</label>
						<label class="feld">Antworten bis
							<input type="date" bind:value={e.gewinn_antwort_bis} />
						</label>
					</div>
				</div>
			{/if}

			<label class="feld">Notiz
				<textarea rows="2" bind:value={e.notiz}></textarea>
			</label>

			{#if store.fehler}<p class="fehler" role="alert">{store.fehler}</p>{/if}
		</div>

		<div class="fuss">
			{#if vorlage}
				<button type="button" class="btn gefahr" onclick={loeschen}>Löschen</button>
			{/if}
			<button type="submit" class="btn primaer" disabled={speichert}>{speichert ? 'Speichert …' : 'Speichern'}</button>
		</div>
	</form>
</dialog>

<style>
	.auslesen {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		margin-top: -4px;
	}
	.les-hinweis {
		font-size: 0.85rem;
		color: var(--muted);
	}
	dialog {
		padding: 0;
		border: 0;
		width: 100%;
		max-width: 560px;
		max-height: 92dvh;
		margin: auto auto 0;
		border-radius: 20px 20px 0 0;
		background: var(--bg);
		color: var(--text);
	}
	@media (min-width: 600px) {
		dialog {
			margin: auto;
			border-radius: 20px;
		}
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.45);
	}
	form {
		display: flex;
		flex-direction: column;
		max-height: 92dvh;
	}
	.kopf {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 16px 16px 8px;
	}
	h2 {
		margin: 0;
		font-size: 20px;
	}
	.zu {
		border: 0;
		background: var(--surface-2);
		width: 36px;
		height: 36px;
		border-radius: 50%;
	}
	.felder {
		overflow-y: auto;
		padding: 8px 16px 16px;
		display: grid;
		gap: 14px;
	}
	.reihe {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}
	.check {
		display: flex;
		gap: 10px;
		align-items: center;
		font-size: 15px;
	}
	.check input {
		width: 22px;
		height: 22px;
		min-height: 0;
		accent-color: var(--accent);
	}
	.gewinn {
		border: 1px solid var(--gold);
		background: var(--gold-soft);
		border-radius: 12px;
		padding: 12px;
		display: grid;
		gap: 10px;
	}
	.gewinn h3 {
		margin: 0;
		font-size: 15px;
		color: var(--gold);
	}
	.fuss {
		display: flex;
		gap: 10px;
		padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--line);
		background: var(--surface);
	}
	.fuss .primaer {
		flex: 1;
	}
	.fehler {
		color: var(--danger);
		margin: 0;
	}
</style>
