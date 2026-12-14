<script lang="ts">
	import { store } from './store.svelte.ts';
	import { importAuswerten, type ImportErgebnis } from './import.ts';
	import { KATEGORIE_LABEL, formatDatum, formatEuro } from './model.ts';

	let { onClose }: { onClose: () => void } = $props();

	let roh = $state('');
	let ergebnis = $state<ImportErgebnis | null>(null);
	let laeuft = $state(false);
	let fertig = $state<number | null>(null);
	let dialog: HTMLDialogElement;

	$effect(() => {
		dialog.showModal();
	});

	async function einfuegen() {
		try {
			roh = await navigator.clipboard.readText();
			pruefen();
		} catch {
			/* Zwischenablage nicht erlaubt: dann manuell einfuegen */
		}
	}

	function pruefen() {
		ergebnis = roh.trim() ? importAuswerten(roh, store.liste) : null;
	}

	let anzahl = $derived((ergebnis?.neu.length ?? 0) + (ergebnis?.aktualisieren.length ?? 0));

	async function importieren() {
		if (!ergebnis || !anzahl) return;
		laeuft = true;
		const ok = (await store.importieren(ergebnis.neu)) && (await store.aktualisierenMehrere(ergebnis.aktualisieren));
		laeuft = false;
		if (ok) fertig = anzahl;
	}
</script>

<dialog bind:this={dialog} onclose={onClose} onclick={(ev) => ev.target === dialog && dialog.close()}>
	<div class="inhalt">
		<div class="kopf">
			<h2>Importieren</h2>
			<button type="button" class="zu" onclick={() => dialog.close()} aria-label="Schließen">✕</button>
		</div>

		<div class="koerper">
			{#if fertig !== null}
				<p class="erfolg">✓ {fertig} {fertig === 1 ? 'Gewinnspiel' : 'Gewinnspiele'} übernommen.</p>
			{:else}
				<p class="hilfe">Liste aus dem Chat kopieren und hier einfügen. Doppelte werden übersprungen, geänderte Links und Fristen übernommen.</p>

				<button class="btn" onclick={einfuegen}>Aus Zwischenablage einfügen</button>

				<label class="feld">
					Liste (JSON)
					<textarea rows="6" bind:value={roh} oninput={pruefen} placeholder={'[ { "titel": "…", "veranstalter": "…" } ]'}></textarea>
				</label>

				{#if ergebnis}
					<div class="zusammenfassung">
						<span class="z neu">{ergebnis.neu.length} neu</span>
						{#if ergebnis.aktualisieren.length}<span class="z neu">{ergebnis.aktualisieren.length} aktualisieren</span>{/if}
						{#if ergebnis.doppelt.length}<span class="z">{ergebnis.doppelt.length} doppelt</span>{/if}
						{#if ergebnis.fehler.length}<span class="z fehlerhaft">{ergebnis.fehler.length} Fehler</span>{/if}
					</div>

					{#each ergebnis.fehler as f}<p class="fehler">{f}</p>{/each}

					{#if ergebnis.aktualisieren.length}
						<ul class="vorschau">
							{#each ergebnis.aktualisieren as a}
								<li>
									<strong>{a.titel}</strong>
									<span>neu: {Object.keys(a.felder).map((k) => (k === 'einsendeschluss' ? 'Frist' : k === 'werbung_pflicht' ? 'Werbeeinwilligung' : k[0].toUpperCase() + k.slice(1))).join(', ')}</span>
								</li>
							{/each}
						</ul>
					{/if}

					{#if ergebnis.neu.length}
						<ul class="vorschau">
							{#each ergebnis.neu as e}
								<li>
									<strong>{e.titel}</strong>
									<span>
										{e.veranstalter} · {KATEGORIE_LABEL[e.kategorie]}
										{#if e.wert_eur} · {formatEuro(e.wert_eur)}{/if}
										{#if e.einsendeschluss} · bis {formatDatum(e.einsendeschluss)}{/if}
									</span>
								</li>
							{/each}
						</ul>
					{/if}
				{/if}

				{#if store.fehler}<p class="fehler" role="alert">{store.fehler}</p>{/if}
			{/if}
		</div>

		<div class="fuss">
			{#if fertig !== null}
				<button class="btn primaer" onclick={() => dialog.close()}>Fertig</button>
			{:else}
				<button class="btn primaer" onclick={importieren} disabled={!anzahl || laeuft}>
					{laeuft ? 'Übernimmt …' : anzahl ? `${anzahl} übernehmen` : 'Importieren'}
				</button>
			{/if}
		</div>
	</div>
</dialog>

<style>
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
	.inhalt {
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
	.koerper {
		overflow-y: auto;
		padding: 8px 16px 16px;
		display: grid;
		gap: 12px;
	}
	.hilfe {
		margin: 0;
		color: var(--muted);
		font-size: 14px;
	}
	textarea {
		font-family: ui-monospace, monospace;
		font-size: 13px;
	}
	.zusammenfassung {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.z {
		font-size: 13px;
		padding: 4px 10px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
	}
	.z.neu {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
	.z.fehlerhaft {
		background: var(--danger-soft);
		color: var(--danger);
	}
	.vorschau {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}
	.vorschau li {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 8px 10px;
		display: grid;
		font-size: 14px;
	}
	.vorschau span {
		color: var(--muted);
		font-size: 13px;
	}
	.fehler {
		color: var(--danger);
		margin: 0;
		font-size: 14px;
	}
	.erfolg {
		margin: 24px 0;
		text-align: center;
		font-size: 18px;
		color: var(--accent);
		font-weight: 600;
	}
	.fuss {
		display: flex;
		padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--line);
		background: var(--surface);
	}
	.fuss .btn {
		flex: 1;
	}
</style>
