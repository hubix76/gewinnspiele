<script lang="ts">
	import { onMount } from 'svelte';
	import { store, demoModus } from '#lib/store.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import Karte from '#lib/Karte.svelte';
	import Editor from '#lib/Editor.svelte';
	import Import from '#lib/Import.svelte';
	import Postfach from '#lib/Postfach.svelte';
	import Abmelden from '#lib/Abmelden.svelte';
	import Durchklick from '#lib/Durchklick.svelte';
	import SpamMelder from '#lib/SpamMelder.svelte';
	import MeineDaten from '#lib/MeineDaten.svelte';
	import { pushAbgleichen, pushAusschalten, pushEinschalten, pushStatus } from '#lib/push.ts';
	import type { Art, Entwurf, Gewinnspiel, Kategorie } from '#lib/model.ts';
	import {
		ART_LABEL,
		KATEGORIE_LABEL,
		effektiverStatus,
		formatEuro,
		gewinnAntwortOffen,
		heute,
		heuteFaellig,
		lohntSich,
		tageBis
	} from '#lib/model.ts';

	type Ansicht = 'offen' | 'faellig' | 'teilgenommen' | 'gewonnen' | 'archiv' | 'alle';
	type Frist = 'alle' | 'heute' | 'woche' | 'monat';
	type Sortierung = 'frist' | 'lohnt' | 'wert' | 'neu';

	const FILTER_KEY = 'gewinn-filter-v1';
	const standard = {
		ansicht: 'offen' as Ansicht,
		suche: '',
		frist: 'alle' as Frist,
		kategorien: [] as Kategorie[],
		art: '' as Art | '',
		minWert: 0,
		ohneWerbung: false,
		sortierung: 'frist' as Sortierung
	};

	let f = $state({ ...standard });
	let filterOffen = $state(false);
	let editor = $state<{ vorlage: Gewinnspiel | null; startwerte?: Partial<Entwurf>; auslesen?: boolean } | null>(null);
	let importOffen = $state(false);
	let datenOffen = $state(false);

	onMount(() => {
		try {
			const raw = localStorage.getItem(FILTER_KEY);
			if (raw) f = { ...standard, ...JSON.parse(raw), suche: '' };
		} catch {
			/* egal */
		}
		store.laden().then(() => {
			geteiltOeffnen();
			durchklickWiederherstellen();
		});
		store.ladeTreffer();
		store.ladeNewsletter();
		store.ladeSpam();
		const neuLaden = () => {
			if (document.visibilityState !== 'visible') return;
			store.ladeTreffer();
			store.ladeNewsletter();
		};
		document.addEventListener('visibilitychange', neuLaden);
		const ansicht = new URLSearchParams(location.search).get('ansicht');
		if (ansicht && ANSICHTEN.some(([k]) => k === ansicht)) {
			f.ansicht = ansicht as Ansicht;
			history.replaceState(null, '', location.pathname);
		}
		pushStatus().then((s) => {
			glocke = s;
			if (s === 'an' && !demoModus) pushAbgleichen();
		});

		// Nach dem Zurueckkommen vom Gewinnspiel nachfragen, ob teilgenommen wurde
		const sichtbar = () => {
			if (document.visibilityState === 'visible' && store.geoeffnet && !durchklick) rueckfrage = store.geoeffnet;
		};
		document.addEventListener('visibilitychange', sichtbar);
		return () => {
			document.removeEventListener('visibilitychange', sichtbar);
			document.removeEventListener('visibilitychange', neuLaden);
		};
	});

	/** Aufruf ueber "Teilen" aus Chrome: neuen Eintrag mit Link und Titel vorausfuellen */
	function geteiltOeffnen() {
		const p = new URLSearchParams(location.search);
		const text = p.get('text') ?? '';
		const link = p.get('link') || text.match(/https?:\/\/\S+/)?.[0] || '';
		if (!link) return;
		let titel = (p.get('titel') ?? '').trim();
		// Chrome schickt oft "Seitentitel https://..." im Textfeld
		if (!titel) titel = text.replace(link, '').trim();
		history.replaceState(null, '', location.pathname);
		const vorhanden = store.liste.find((g) => g.link === link);
		editor = vorhanden ? { vorlage: vorhanden } : { vorlage: null, startwerte: { link, titel }, auslesen: true };
	}

	let glocke = $state<'an' | 'aus' | 'blockiert' | 'nicht-moeglich'>('aus');
	let meldung = $state<string | null>(null);

	let rueckgaengig = $state<(() => void) | null>(null);
	let meldungTimer: ReturnType<typeof setTimeout> | undefined;

	function melden(text: string, undo: (() => void) | null = null, lang = false) {
		meldung = text;
		rueckgaengig = undo;
		clearTimeout(meldungTimer);
		meldungTimer = setTimeout(() => {
			meldung = null;
			rueckgaengig = null;
		}, lang ? 12000 : undo ? 5000 : 4000);
	}

	function gewischt(g: Gewinnspiel, aktion: 'erledigt' | 'ignoriert') {
		const vorher = { status: g.status, zuletzt_teilgenommen: g.zuletzt_teilgenommen };
		store.aendern(
			g.id,
			aktion === 'erledigt' ? { status: 'teilgenommen', zuletzt_teilgenommen: heute() } : { status: 'ignoriert' }
		);
		melden(`${aktion === 'erledigt' ? 'Erledigt' : 'Ignoriert'}: ${g.titel}`, () => {
			store.aendern(g.id, vorher);
			meldung = null;
			rueckgaengig = null;
		});
	}

	async function glockeTippen() {
		if (demoModus) return melden('Erinnerungen gehen erst mit verbundener Datenbank.');
		if (glocke === 'nicht-moeglich') return melden('Dieser Browser unterstützt keine Benachrichtigungen.');
		if (glocke === 'blockiert')
			return melden('Benachrichtigungen sind blockiert. In den Chrome-Einstellungen für diese Seite erlauben.');
		if (glocke === 'an') {
			if (!confirm('Tägliche Erinnerungen auf diesem Gerät ausschalten?')) return;
			await pushAusschalten();
			glocke = 'aus';
			return melden('Erinnerungen ausgeschaltet.');
		}
		meldung = 'Erinnerungen werden eingeschaltet …';
		const fehler = await pushEinschalten();
		glocke = await pushStatus();
		melden(fehler ?? 'Erinnerungen an. Du bekommst morgens eine Nachricht, wenn etwas fällig ist.', null, Boolean(fehler));
	}

	// ---------- Durchklick-Modus ----------
	type DurchklickStart = { pos: number; geoeffnet: boolean; zaehler: { erledigt: number; uebersprungen: number; ignoriert: number } };
	let durchklick = $state<{ ids: string[]; start?: DurchklickStart } | null>(null);

	function durchklickStarten() {
		rueckfrage = null;
		store.geoeffnet = null;
		durchklick = { ids: [...durchklickIds] };
	}

	/** Falls Android die App beim Wechsel beendet hat: angefangenen Durchgang fortsetzen */
	function durchklickWiederherstellen() {
		try {
			const d = JSON.parse(localStorage.getItem('gewinn-durchklick-v1') ?? 'null');
			if (d && d.tag === heute() && Array.isArray(d.ids) && d.pos < d.ids.length) {
				durchklick = { ids: d.ids, start: { pos: d.pos, geoeffnet: d.geoeffnet, zaehler: d.zaehler } };
			}
		} catch {
			/* egal */
		}
	}

	let rueckfrage = $state<string | null>(null);
	let rueckfrageEintrag = $derived(store.liste.find((g) => g.id === rueckfrage) ?? null);

	function rueckfrageAntwort(teilgenommen: boolean) {
		if (teilgenommen && rueckfrage) {
			store.aendern(rueckfrage, { status: 'teilgenommen', zuletzt_teilgenommen: heute() });
		}
		rueckfrage = null;
		store.geoeffnet = null;
	}

	$effect(() => {
		const { suche, ...rest } = f;
		try {
			localStorage.setItem(FILTER_KEY, JSON.stringify(rest));
		} catch {
			/* egal */
		}
	});

	function passtAnsicht(g: Gewinnspiel, a: Ansicht): boolean {
		const s = effektiverStatus(g);
		switch (a) {
			case 'offen':
				return s === 'neu' || heuteFaellig(g);
			case 'faellig':
				return heuteFaellig(g);
			case 'teilgenommen':
				return s === 'teilgenommen';
			case 'gewonnen':
				return s === 'gewonnen';
			case 'archiv':
				return s === 'abgelaufen' || s === 'verloren' || s === 'ignoriert';
			default:
				return true;
		}
	}

	let zaehler = $derived({
		offen: store.liste.filter((g) => passtAnsicht(g, 'offen')).length,
		faellig: store.liste.filter((g) => passtAnsicht(g, 'faellig')).length,
		teilgenommen: store.liste.filter((g) => passtAnsicht(g, 'teilgenommen')).length,
		gewonnen: store.liste.filter((g) => passtAnsicht(g, 'gewonnen')).length,
		archiv: store.liste.filter((g) => passtAnsicht(g, 'archiv')).length,
		alle: store.liste.length
	});

	let offeneGewinne = $derived(store.liste.filter(gewinnAntwortOffen).length);

	let gewinnSumme = $derived(
		store.liste.filter((g) => g.status === 'gewonnen').reduce((s, g) => s + (g.wert_eur ?? 0), 0)
	);

	let aktiveFilter = $derived(
		(f.frist !== 'alle' ? 1 : 0) +
			(f.kategorien.length ? 1 : 0) +
			(f.art ? 1 : 0) +
			(f.minWert > 0 ? 1 : 0) +
			(f.ohneWerbung ? 1 : 0)
	);

	let ergebnis = $derived.by(() => {
		const q = f.suche.trim().toLowerCase();
		const grenze = f.frist === 'heute' ? 0 : f.frist === 'woche' ? 7 : f.frist === 'monat' ? 30 : null;
		const liste = store.liste.filter((g) => {
			if (!passtAnsicht(g, f.ansicht)) return false;
			if (q && !`${g.titel} ${g.veranstalter} ${g.preis ?? ''} ${g.notiz ?? ''}`.toLowerCase().includes(q)) return false;
			if (grenze !== null) {
				const t = tageBis(g.einsendeschluss);
				if (t === null || t < 0 || t > grenze) return false;
			}
			if (f.kategorien.length && !f.kategorien.includes(g.kategorie)) return false;
			if (f.art && g.art !== f.art) return false;
			if (f.minWert > 0 && (g.wert_eur ?? 0) < f.minWert) return false;
			if (f.ohneWerbung && g.werbung_pflicht) return false;
			return true;
		});
		const fristWert = (g: Gewinnspiel) => tageBis(g.einsendeschluss) ?? 99999;
		return liste.sort((a, b) => {
			// Gewinne mit offener Rueckmeldung immer ganz oben
			const ga = gewinnAntwortOffen(a) ? 0 : 1;
			const gb = gewinnAntwortOffen(b) ? 0 : 1;
			if (ga !== gb) return ga - gb;
			if (f.sortierung === 'lohnt') return lohntSich(b) - lohntSich(a);
			if (f.sortierung === 'wert') return (b.wert_eur ?? 0) - (a.wert_eur ?? 0);
			if (f.sortierung === 'neu') return b.erstellt_am.localeCompare(a.erstellt_am);
			// Frist: heute faellige zuerst, dann nach Ablauf
			const fa = heuteFaellig(a) ? 0 : 1;
			const fb = heuteFaellig(b) ? 0 : 1;
			return fa - fb || fristWert(a) - fristWert(b);
		});
	});

	// Durchklick: alle offenen bzw. faelligen Eintraege mit Link, in der angezeigten Reihenfolge
	let durchklickIds = $derived(
		ergebnis.filter((g) => g.link && (effektiverStatus(g) === 'neu' || heuteFaellig(g))).map((g) => g.id)
	);

	function toggleKategorie(k: Kategorie) {
		f.kategorien = f.kategorien.includes(k) ? f.kategorien.filter((x) => x !== k) : [...f.kategorien, k];
	}

	function filterZuruecksetzen() {
		f = { ...standard, ansicht: f.ansicht, sortierung: f.sortierung };
	}

	async function abmelden() {
		if (demoModus) {
			try {
				sessionStorage.removeItem('demo-login');
			} catch {
				/* egal */
			}
			location.reload();
			return;
		}
		await supabase.auth.signOut();
	}

	const ANSICHTEN: [Ansicht, string][] = [
		['offen', 'Offen'],
		['faellig', 'Heute fällig'],
		['teilgenommen', 'Teilgenommen'],
		['gewonnen', 'Gewonnen'],
		['archiv', 'Archiv'],
		['alle', 'Alle']
	];
</script>

<div class="app">
	<header class="top">
		<div class="titelzeile">
			<h1>Gewinnspiele</h1>
			<div class="kopfknoepfe">
				<button
					class="btn klein glocke"
					class:an={glocke === 'an'}
					onclick={glockeTippen}
					aria-label={glocke === 'an' ? 'Erinnerungen ausschalten' : 'Erinnerungen einschalten'}
					title={glocke === 'an' ? 'Erinnerungen an' : 'Erinnerungen aus'}
				>
					<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11c0-3.07-1.63-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>{#if glocke !== 'an'}<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 4l16 16"/>{/if}</svg>
				</button>
				<button class="btn klein ikon" onclick={() => (datenOffen = true)} aria-label="Meine Daten" title="Meine Daten">
					<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
				</button>
				<button class="btn klein" onclick={() => (importOffen = true)}>Import</button>
				<button class="btn klein ikon" onclick={abmelden} aria-label="Abmelden" title="Abmelden">
					<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M10 17l1.4-1.4-2.6-2.6H20v-2H8.8l2.6-2.6L10 7l-5 5 5 5zM4 5h7V3H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7v-2H4V5z"/></svg>
				</button>
			</div>
		</div>

		<div class="stats">
			<button class="stat" onclick={() => (f.ansicht = 'offen')}>
				<strong>{zaehler.offen}</strong><span>offen</span>
			</button>
			<button class="stat" onclick={() => (f.ansicht = 'faellig')}>
				<strong>{zaehler.faellig}</strong><span>heute fällig</span>
			</button>
			<button class="stat gold" onclick={() => (f.ansicht = 'gewonnen')}>
				<strong>{zaehler.gewonnen}</strong>
				<span>{offeneGewinne ? `${offeneGewinne} antworten!` : gewinnSumme ? formatEuro(gewinnSumme) : 'gewonnen'}</span>
			</button>
		</div>

		<div class="suchzeile">
			<input type="search" placeholder="Suchen …" bind:value={f.suche} aria-label="Suchen" />
			<button
				class="btn filterknopf"
				aria-expanded={filterOffen}
				onclick={() => (filterOffen = !filterOffen)}
			>
				Filter{#if aktiveFilter}<span class="badge">{aktiveFilter}</span>{/if}
			</button>
		</div>

		<nav class="ansichten" aria-label="Ansicht">
			{#each ANSICHTEN as [key, label]}
				<button class="chip" aria-pressed={f.ansicht === key} onclick={() => (f.ansicht = key)}>
					{label} <span class="zahl">{zaehler[key]}</span>
				</button>
			{/each}
		</nav>
	</header>

	{#if filterOffen}
		<section class="filter" aria-label="Filter">
			<div class="gruppe">
				<h4>Einsendeschluss</h4>
				<div class="chips">
					{#each [['alle', 'Alle'], ['heute', 'Heute'], ['woche', '7 Tage'], ['monat', '30 Tage']] as [k, l]}
						<button class="chip" aria-pressed={f.frist === k} onclick={() => (f.frist = k as Frist)}>{l}</button>
					{/each}
				</div>
			</div>

			<div class="gruppe">
				<h4>Kategorie</h4>
				<div class="chips">
					{#each Object.entries(KATEGORIE_LABEL) as [k, l]}
						<button class="chip" aria-pressed={f.kategorien.includes(k as Kategorie)} onclick={() => toggleKategorie(k as Kategorie)}>{l}</button>
					{/each}
				</div>
			</div>

			<div class="reihe">
				<label class="feld">Teilnahme per
					<select bind:value={f.art}>
						<option value="">Alle</option>
						{#each Object.entries(ART_LABEL) as [k, l]}<option value={k}>{l}</option>{/each}
					</select>
				</label>
				<label class="feld">Sortierung
					<select bind:value={f.sortierung}>
						<option value="frist">Nach Frist</option>
						<option value="lohnt">Lohnt sich</option>
						<option value="wert">Nach Wert</option>
						<option value="neu">Zuletzt hinzugefügt</option>
					</select>
				</label>
			</div>

			<label class="feld">
				Mindestwert: <strong>{f.minWert ? formatEuro(f.minWert) : 'egal'}</strong>
				<input type="range" min="0" max="2000" step="50" bind:value={f.minWert} />
			</label>

			<label class="check">
				<input type="checkbox" bind:checked={f.ohneWerbung} />
				Nur ohne Pflicht zur Werbeeinwilligung
			</label>

			<div class="filterfuss">
				<button class="btn" onclick={filterZuruecksetzen} disabled={!aktiveFilter}>Zurücksetzen</button>
				<button class="btn primaer" onclick={() => (filterOffen = false)}>{ergebnis.length} anzeigen</button>
			</div>
		</section>
	{/if}

	<main>
		{#if demoModus}
			<p class="demo">Demo-Modus mit Beispieldaten. Für echte Daten Supabase verbinden (siehe README).</p>
		{/if}
		{#if store.fehler}
			<p class="fehler" role="alert">{store.fehler}</p>
		{/if}

		<Abmelden />
		<SpamMelder />
		<Postfach onEdit={(x) => (editor = { vorlage: x })} onNeu={(startwerte) => (editor = { vorlage: null, startwerte })} />

		{#if store.laedt && !store.liste.length}
			<p class="leer">Lädt …</p>
		{:else if !ergebnis.length}
			<div class="leer">
				<p>Keine Gewinnspiele in dieser Ansicht.</p>
				{#if aktiveFilter || f.suche}
					<button class="btn" onclick={() => { filterZuruecksetzen(); f.suche = ''; }}>Filter zurücksetzen</button>
				{/if}
			</div>
		{:else}
			{#if f.ansicht === 'offen' || f.ansicht === 'faellig'}
				{#if durchklickIds.length > 1}
					<button class="btn primaer durchklick-start" onclick={durchklickStarten}>
						▶ Alle {durchklickIds.length} nacheinander abarbeiten
					</button>
				{/if}
				<p class="wischtipp">Tipp: Karte nach rechts wischen = erledigt, nach links = ignorieren</p>
			{/if}
			<div class="liste">
				{#each ergebnis as g (g.id)}
					<Karte {g} onEdit={(x) => (editor = { vorlage: x })} onWisch={gewischt} />
				{/each}
			</div>
		{/if}
	</main>

	<button class="fab" onclick={() => (editor = { vorlage: null })} aria-label="Gewinnspiel hinzufügen">
		<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M11 5h2v14h-2zM5 11h14v2H5z"/></svg>
	</button>

	{#if meldung}
		<div class="meldung" class:mit-undo={rueckgaengig} role="status">
			<span>{meldung}</span>
			{#if rueckgaengig}<button class="undo" onclick={rueckgaengig}>Rückgängig</button>{/if}
		</div>
	{/if}

	{#if durchklick}
		<Durchklick ids={durchklick.ids} start={durchklick.start} onEnde={() => (durchklick = null)} />
	{:else if rueckfrageEintrag}
		<div class="rueckfrage" role="dialog" aria-label="Teilnahme bestätigen">
			<p>Teilgenommen bei <strong>{rueckfrageEintrag.titel}</strong>?</p>
			<div class="rf-knoepfe">
				<button class="btn rf-nein" onclick={() => rueckfrageAntwort(false)}>Noch nicht</button>
				<button class="btn rf-ja" onclick={() => rueckfrageAntwort(true)}>✓ Ja, erledigt</button>
			</div>
		</div>
	{/if}

	{#if datenOffen}
		<MeineDaten onClose={() => (datenOffen = false)} />
	{/if}
	{#if importOffen}
		<Import onClose={() => (importOffen = false)} />
	{/if}

	{#if editor}
		<Editor vorlage={editor.vorlage} startwerte={editor.startwerte} auslesen={editor.auslesen} onClose={() => (editor = null)} />
	{/if}
</div>

<style>
	.app {
		max-width: 640px;
		margin: 0 auto;
		min-height: 100dvh;
		padding-bottom: calc(96px + env(safe-area-inset-bottom));
	}
	.top {
		position: sticky;
		top: 0;
		z-index: 5;
		background: color-mix(in srgb, var(--bg) 92%, transparent);
		backdrop-filter: blur(10px);
		padding: calc(12px + env(safe-area-inset-top)) 16px 10px;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
		border-bottom: 1px solid var(--line);
	}
	.titelzeile {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.glocke,
	.ikon {
		color: var(--muted);
	}
	.glocke.an {
		color: var(--accent);
		border-color: var(--accent);
	}
	.meldung {
		position: fixed;
		left: 50%;
		top: calc(16px + env(safe-area-inset-top));
		transform: translateX(-50%);
		width: min(92vw, 420px);
		z-index: 30;
		background: var(--text);
		color: var(--bg);
		padding: 12px 14px;
		border-radius: 12px;
		font-size: 14px;
		box-shadow: 0 8px 30px rgb(0 0 0 / 0.25);
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.meldung span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meldung.mit-undo {
		top: auto;
		bottom: calc(92px + env(safe-area-inset-bottom));
	}
	.undo {
		flex: none;
		border: 0;
		background: transparent;
		color: var(--accent-soft);
		font-weight: 700;
		font-size: 14px;
		padding: 6px 4px;
	}
	.kopfknoepfe {
		display: flex;
		gap: 6px;
		flex: none;
	}
	.kopfknoepfe .btn {
		padding: 0 10px;
		font-size: 13px;
	}
	h1 {
		margin: 0;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: clamp(19px, 6vw, 24px);
		letter-spacing: -0.01em;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}
	.stat {
		border: 1px solid var(--line);
		background: var(--surface);
		border-radius: 12px;
		padding: 8px 10px;
		text-align: left;
		display: grid;
		line-height: 1.15;
	}
	.stat strong {
		font-size: 22px;
	}
	.stat span {
		font-size: 12px;
		color: var(--muted);
	}
	.stat.gold strong {
		color: var(--gold);
	}
	.suchzeile {
		display: flex;
		gap: 8px;
	}
	.suchzeile input {
		flex: 1;
	}
	.filterknopf {
		flex: none;
	}
	.filterknopf[aria-expanded='true'] {
		background: var(--text);
		color: var(--bg);
		border-color: var(--text);
	}
	.badge {
		background: var(--accent);
		color: var(--accent-text);
		border-radius: 999px;
		font-size: 12px;
		min-width: 20px;
		height: 20px;
		display: inline-grid;
		place-items: center;
		padding: 0 6px;
	}
	.ansichten {
		display: flex;
		gap: 6px;
		overflow-x: auto;
		margin: 0 -16px;
		padding: 0 16px 2px;
		scrollbar-width: none;
	}
	.ansichten::-webkit-scrollbar {
		display: none;
	}
	.filter {
		margin: 12px 16px 0;
		padding: 16px;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		display: grid;
		gap: 16px;
	}
	.gruppe h4 {
		margin: 0 0 8px;
		font-size: 14px;
		color: var(--muted);
		font-weight: 500;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.reihe {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}
	input[type='range'] {
		padding: 0;
		min-height: 32px;
		border: 0;
		background: transparent;
		accent-color: var(--accent);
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
	.filterfuss {
		display: flex;
		gap: 10px;
	}
	.filterfuss .primaer {
		flex: 1;
	}
	main {
		padding: 12px 16px;
	}
	.liste {
		overflow-x: hidden;
		padding: 4px 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}
	.wischtipp {
		margin: 0 0 10px;
		font-size: 12px;
		color: var(--muted);
		text-align: center;
	}
	.leer {
		text-align: center;
		color: var(--muted);
		padding: 48px 0;
	}
	.demo {
		font-size: 13px;
		background: var(--warn-soft);
		color: var(--warn);
		padding: 8px 12px;
		border-radius: 10px;
		margin: 0 0 12px;
	}
	.fehler {
		background: var(--danger-soft);
		color: var(--danger);
		padding: 8px 12px;
		border-radius: 10px;
	}
	.durchklick-start {
		width: 100%;
		min-height: 46px;
		margin-bottom: 8px;
	}
	.rueckfrage {
		position: fixed;
		left: 12px;
		right: 12px;
		bottom: calc(12px + env(safe-area-inset-bottom));
		max-width: 616px;
		margin: 0 auto;
		z-index: 20;
		background: var(--accent);
		color: var(--accent-text);
		border: 0;
		border-radius: 16px;
		padding: 16px;
		box-shadow: 0 8px 30px rgb(0 0 0 / 0.35);
		font-size: 16px;
		display: grid;
		gap: 12px;
	}
	.rueckfrage p {
		margin: 0;
	}
	.rf-knoepfe {
		display: flex;
		gap: 8px;
	}
	.rf-knoepfe .btn {
		flex: 1;
		font-weight: 700;
	}
	.rf-nein {
		background: transparent;
		color: var(--accent-text);
		border: 1.5px solid currentColor;
	}
	.rf-ja {
		background: var(--accent-text);
		color: var(--accent);
		border: 0;
	}
	.fab {
		position: fixed;
		right: max(16px, calc(50% - 304px));
		bottom: calc(20px + env(safe-area-inset-bottom));
		width: 60px;
		height: 60px;
		border-radius: 18px;
		border: 0;
		background: var(--accent);
		color: var(--accent-text);
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.25);
		display: grid;
		place-items: center;
	}
</style>
