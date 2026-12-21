import type { Art, Aufwand, Entwurf, Gewinnspiel, Kategorie, Rhythmus } from './model.ts';
import { ART_LABEL, AUFWAND_LABEL, KATEGORIE_LABEL, RHYTHMUS_LABEL } from './model.ts';
import { aliasFuer } from './alias.ts';

export interface ImportErgebnis {
	neu: Entwurf[];
	/** schon vorhandene Eintraege, bei denen sich Link, Frist o. ae. geaendert haben */
	aktualisieren: { id: string; titel: string; felder: Partial<Gewinnspiel> }[];
	doppelt: { titel: string; grund: string }[];
	fehler: string[];
}

/** Link ohne Tracking-Parameter, Protokoll und abschliessenden Schraegstrich, zum Vergleichen */
export function normLink(link: string | null | undefined): string {
	if (!link) return '';
	try {
		const u = new URL(link.trim());
		[...u.searchParams.keys()].forEach((k) => {
			if (/^(utm_|fbclid|gclid|ref)/i.test(k)) u.searchParams.delete(k);
		});
		return (u.host.replace(/^www\./, '') + u.pathname.replace(/\/$/, '') + u.search).toLowerCase();
	} catch {
		return link.trim().toLowerCase();
	}
}

const FUELL = new Set(['gewinnspiel', 'gewinnen', 'gewinne', 'verlosung', 'urlaub', 'reise', 'nächte', 'naechte', 'personen', 'inklusive', 'für', 'fuer', 'mit', 'und', 'oder', 'eine', 'einen', 'einem', 'zwei', 'drei', 'tage']);
/** Kennwoerter eines Titels (klein, ohne Fuellwoerter), fuer die Aehnlichkeitspruefung */
function woerter(t: string): Set<string> {
	return new Set(
		t
			.toLowerCase()
			.split(/[^a-z0-9äöüß]+/)
			.filter((w) => w.length >= 4 && !FUELL.has(w))
	);
}
function hostVon(link: string | null | undefined): string {
	return normLink(link).split('/')[0];
}
/** Gleicher Veranstalter (Seite oder Name) und ueberwiegend gleiche Kennwoerter im Titel */
function aehnlich(titel: string, veranstalter: string, link: string | null, g: Gewinnspiel): boolean {
	const gleicherAnbieter =
		(!!link && !!g.link && hostVon(link) === hostVon(g.link)) ||
		veranstalter.toLowerCase().trim() === g.veranstalter.toLowerCase().trim();
	if (!gleicherAnbieter) return false;
	const a = woerter(titel);
	const b = woerter(g.titel);
	if (!a.size || !b.size) return false;
	const gemeinsam = [...a].filter((w) => b.has(w)).length;
	return gemeinsam / Math.min(a.size, b.size) >= 0.6;
}

function schluessel(titel: string, veranstalter: string) {
	return (titel + '|' + veranstalter).toLowerCase().replace(/\s+/g, ' ').trim();
}

function enumWert<T extends string>(wert: unknown, erlaubt: Record<T, string>, standard: T): T {
	const s = String(wert ?? '').toLowerCase().trim();
	if (s in erlaubt) return s as T;
	// auch die deutschen Anzeigenamen akzeptieren, z. B. "Reise" oder "Täglich"
	const treffer = (Object.entries(erlaubt) as [T, string][]).find(([, l]) => l.toLowerCase() === s);
	return treffer ? treffer[0] : standard;
}

function datum(wert: unknown): string | null {
	const s = String(wert ?? '').trim();
	if (!s) return null;
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
	const m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
	if (m) {
		const j = m[3].length === 2 ? '20' + m[3] : m[3];
		return `${j}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
	}
	return null;
}

function text(wert: unknown): string | null {
	const s = String(wert ?? '').trim();
	return s ? s : null;
}

/** Wertet eingefuegtes JSON aus und trennt neue, doppelte und fehlerhafte Eintraege */
export function importAuswerten(roh: string, vorhanden: Gewinnspiel[]): ImportErgebnis {
	const ergebnis: ImportErgebnis = { neu: [], aktualisieren: [], doppelt: [], fehler: [] };

	let daten: unknown;
	try {
		// Codeblock-Zaeune aus dem Chat entfernen, falls mitkopiert
		daten = JSON.parse(roh.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''));
	} catch {
		ergebnis.fehler.push('Das ist kein gültiges JSON. Bitte die Liste vollständig kopieren.');
		return ergebnis;
	}
	const liste = Array.isArray(daten) ? daten : [daten];

	const nachLink = new Map(vorhanden.filter((g) => g.link).map((g) => [normLink(g.link), g]));
	const nachKey = new Map(vorhanden.map((g) => [schluessel(g.titel, g.veranstalter), g]));
	const links = new Set<string>();
	const keys = new Set<string>();

	liste.forEach((eintrag, i) => {
		if (!eintrag || typeof eintrag !== 'object') {
			ergebnis.fehler.push(`Eintrag ${i + 1}: kein Objekt`);
			return;
		}
		const o = eintrag as Record<string, unknown>;
		const titel = text(o.titel);
		const veranstalter = text(o.veranstalter);
		if (!titel || !veranstalter) {
			ergebnis.fehler.push(`Eintrag ${i + 1}: Titel oder Veranstalter fehlt`);
			return;
		}
		const link = text(o.link);
		const nl = normLink(link);
		const key = schluessel(titel, veranstalter);
		if ((nl && links.has(nl)) || keys.has(key)) {
			ergebnis.doppelt.push({ titel, grund: 'doppelt in der Liste' });
			return;
		}
		const alt = nachKey.get(key) ?? (nl ? nachLink.get(nl) : undefined);
		if (alt) {
			// Vorhanden: nur Felder uebernehmen, die in der Liste stehen und sich unterscheiden
			const felder: Partial<Gewinnspiel> = {};
			if (link && normLink(link) !== normLink(alt.link)) felder.link = link;
			const frist = datum(o.einsendeschluss);
			if (frist && frist !== alt.einsendeschluss) felder.einsendeschluss = frist;
			const notiz = text(o.notiz);
			if (notiz && notiz !== alt.notiz) felder.notiz = notiz;
			if ('werbung_pflicht' in o) {
				const w = o.werbung_pflicht === true || o.werbung_pflicht === 'ja';
				if (w !== alt.werbung_pflicht) felder.werbung_pflicht = w;
			}
			if ('art' in o) {
				const a = enumWert<Art>(o.art, ART_LABEL, alt.art);
				if (a !== alt.art) felder.art = a;
			}
			const anz = Number(o.anzahl_gewinne);
			if (anz > 0 && Math.round(anz) !== alt.anzahl_gewinne) felder.anzahl_gewinne = Math.round(anz);
			const q = text(o.quelle);
			if (q && q !== alt.quelle) felder.quelle = q;
			// Rhythmus nur aendern, wenn er ausdruecklich angegeben ist
			if (o.rhythmus) {
				const r = enumWert<Rhythmus>(o.rhythmus, RHYTHMUS_LABEL, alt.rhythmus);
				if (r !== alt.rhythmus) felder.rhythmus = r;
			}
			if (Object.keys(felder).length) ergebnis.aktualisieren.push({ id: alt.id, titel, felder });
			else ergebnis.doppelt.push({ titel, grund: 'schon vorhanden' });
			links.add(nl);
			keys.add(key);
			return;
		}
		// Gleicher Anbieter mit sehr aehnlichem Titel: nicht noch einmal anlegen
		const aehnlicher = vorhanden.find((g) => aehnlich(titel, veranstalter, link, g));
		if (aehnlicher) {
			ergebnis.doppelt.push({ titel, grund: `ähnlich schon vorhanden: „${aehnlicher.titel}“` });
			return;
		}
		if (nl) links.add(nl);
		keys.add(key);

		const wert = Number(o.wert_eur);
		ergebnis.neu.push({
			titel,
			veranstalter,
			preis: text(o.preis),
			wert_eur: Number.isFinite(wert) && wert > 0 ? Math.round(wert) : null,
			kategorie: enumWert<Kategorie>(o.kategorie, KATEGORIE_LABEL, 'sonstiges'),
			art: enumWert<Art>(o.art, ART_LABEL, 'formular'),
			rhythmus: enumWert<Rhythmus>(o.rhythmus, RHYTHMUS_LABEL, 'einmalig'),
			link,
			quelle: text(o.quelle),
			einsendeschluss: datum(o.einsendeschluss),
			alias: text(o.alias) ?? (aliasFuer(veranstalter) || null),
			werbung_pflicht: o.werbung_pflicht === true || o.werbung_pflicht === 'ja',
			status: 'neu',
			zuletzt_teilgenommen: null,
			notiz: text(o.notiz),
			...(Number(o.anzahl_gewinne) > 0 ? { anzahl_gewinne: Math.round(Number(o.anzahl_gewinne)) } : {}),
			...(o.aufwand && String(o.aufwand).toLowerCase() in AUFWAND_LABEL
				? { aufwand: String(o.aufwand).toLowerCase() as Aufwand }
				: {})
		});
	});

	return ergebnis;
}
