<script lang="ts">
	// "Meine Daten": eigene Angaben zum schnellen Kopieren in Gewinnspiel-Formulare.
	// Bleibt nur auf diesem Geraet (localStorage), geht an keinen Server.
	let { onClose, alias = null }: { onClose: () => void; alias?: string | null } = $props();

	const SPEICHER = 'gewinn-meine-daten-v1';
	type Daten = {
		anrede: string;
		vorname: string;
		nachname: string;
		strasse: string;
		hausnr: string;
		plz: string;
		ort: string;
		land: string;
		geburtsdatum: string; // YYYY-MM-DD
		telefon: string;
	};
	const LEER: Daten = { anrede: '', vorname: '', nachname: '', strasse: '', hausnr: '', plz: '', ort: '', land: 'Deutschland', geburtsdatum: '', telefon: '' };

	function laden(): Daten {
		try {
			return { ...LEER, ...JSON.parse(localStorage.getItem(SPEICHER) ?? '{}') };
		} catch {
			return { ...LEER };
		}
	}

	let d = $state<Daten>(laden());
	let bearbeiten = $state(!d.vorname && !d.nachname);
	let kopiert = $state<string | null>(null);
	let dialog: HTMLDialogElement;

	$effect(() => {
		dialog.showModal();
	});

	function speichern() {
		try {
			localStorage.setItem(SPEICHER, JSON.stringify(d));
		} catch {
			/* egal */
		}
		bearbeiten = false;
	}

	const geb = $derived(d.geburtsdatum ? d.geburtsdatum.split('-').reverse().join('.') : '');

	let zeilen = $derived(
		(
			[
				['E-Mail (Alias)', alias ?? ''],
				['Anrede', d.anrede],
				['Vorname', d.vorname],
				['Nachname', d.nachname],
				['Vor- und Nachname', [d.vorname, d.nachname].filter(Boolean).join(' ')],
				['Straße', d.strasse],
				['Hausnummer', d.hausnr],
				['Straße und Nr.', [d.strasse, d.hausnr].filter(Boolean).join(' ')],
				['PLZ', d.plz],
				['Ort', d.ort],
				['PLZ und Ort', [d.plz, d.ort].filter(Boolean).join(' ')],
				['Land', d.land],
				['Geburtsdatum', geb],
				['Telefon', d.telefon]
			] as [string, string][]
		).filter(([, w]) => w.trim())
	);

	async function kopieren(label: string, wert: string) {
		try {
			await navigator.clipboard.writeText(wert);
			kopiert = label;
			setTimeout(() => kopiert === label && (kopiert = null), 1800);
		} catch {
			/* Zwischenablage nicht erlaubt */
		}
	}
</script>

<dialog bind:this={dialog} onclose={onClose} onclick={(ev) => ev.target === dialog && dialog.close()}>
	<div class="inhalt">
		<div class="kopf">
			<h2>👤 Meine Daten</h2>
			<button type="button" class="zu" onclick={() => dialog.close()} aria-label="Schließen">✕</button>
		</div>

		<div class="koerper">
			{#if bearbeiten}
				<p class="hilfe">Bleibt nur auf diesem Handy gespeichert und wird nirgendwohin geschickt.</p>
				<form
					onsubmit={(ev) => {
						ev.preventDefault();
						speichern();
					}}
				>
					<label class="feld">
						Anrede
						<select bind:value={d.anrede}>
							<option value="">–</option>
							<option>Herr</option>
							<option>Frau</option>
							<option>Divers</option>
						</select>
					</label>
					<div class="zwei">
						<label class="feld">Vorname<input bind:value={d.vorname} autocomplete="given-name" /></label>
						<label class="feld">Nachname<input bind:value={d.nachname} autocomplete="family-name" /></label>
					</div>
					<div class="zwei breit">
						<label class="feld">Straße<input bind:value={d.strasse} autocomplete="address-line1" /></label>
						<label class="feld">Nr.<input bind:value={d.hausnr} /></label>
					</div>
					<div class="zwei schmal">
						<label class="feld">PLZ<input bind:value={d.plz} inputmode="numeric" autocomplete="postal-code" /></label>
						<label class="feld">Ort<input bind:value={d.ort} autocomplete="address-level2" /></label>
					</div>
					<label class="feld">Land<input bind:value={d.land} autocomplete="country-name" /></label>
					<label class="feld">Geburtsdatum<input type="date" bind:value={d.geburtsdatum} autocomplete="bday" /></label>
					<label class="feld">
						Telefon
						<input type="tel" bind:value={d.telefon} autocomplete="tel" />
						<small>Nur angeben, wenn ein Formular es wirklich verlangt.</small>
					</label>
					<button class="btn primaer" type="submit">Speichern</button>
				</form>
			{:else}
				<p class="hilfe">Antippen kopiert den Wert. Dann im Formular lange drücken und einfügen.</p>
				<ul>
					{#each zeilen as [label, wert] (label)}
						<li>
							<button class="wert" class:ok={kopiert === label} onclick={() => kopieren(label, wert)}>
								<span class="label">{label}</span>
								<span class="text">{wert}</span>
								<span class="aktion">{kopiert === label ? '✓ kopiert' : 'kopieren'}</span>
							</button>
						</li>
					{/each}
				</ul>
				<button class="btn" onclick={() => (bearbeiten = true)}>Daten bearbeiten</button>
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
		color: inherit;
		width: 36px;
		height: 36px;
		border-radius: 50%;
	}
	.koerper {
		overflow-y: auto;
		padding: 8px 16px calc(16px + env(safe-area-inset-bottom));
		display: grid;
		gap: 12px;
	}
	.hilfe {
		margin: 0;
		color: var(--muted);
		font-size: 14px;
	}
	form {
		display: grid;
		gap: 10px;
	}
	.zwei {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}
	.zwei.breit {
		grid-template-columns: 1fr 80px;
	}
	.zwei.schmal {
		grid-template-columns: 100px 1fr;
	}
	small {
		color: var(--muted);
		font-weight: 400;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}
	.wert {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto;
		text-align: left;
		gap: 2px 10px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: inherit;
		border-radius: 12px;
		padding: 8px 12px;
	}
	.wert.ok {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.label {
		grid-column: 1;
		font-size: 12px;
		color: var(--muted);
	}
	.text {
		grid-column: 1;
		font-size: 16px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.aktion {
		grid-column: 2;
		grid-row: 1 / 3;
		align-self: center;
		color: var(--accent);
		font-size: 13px;
		font-weight: 600;
	}
</style>
