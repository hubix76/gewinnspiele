import type { Art, Entwurf, Gewinnspiel, Kategorie, Rhythmus } from './model.ts';
import { ART_LABEL, KATEGORIE_LABEL, RHYTHMUS_LABEL } from './model.ts';
import { aliasFuer } from './alias.ts';

export interface ImportErgebnis {
	neu: Entwurf[];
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
	const ergebnis: ImportErgebnis = { neu: [], doppelt: [], fehler: [] };

	let daten: unknown;
	try {
		// Codeblock-Zaeune aus dem Chat entfernen, falls mitkopiert
		daten = JSON.parse(roh.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''));
	} catch {
		ergebnis.fehler.push('Das ist kein gültiges JSON. Bitte die Liste vollständig kopieren.');
		return ergebnis;
	}
	const liste = Array.isArray(daten) ? daten : [daten];

	const links = new Set(vorhanden.map((g) => normLink(g.link)).filter(Boolean));
	const keys = new Set(vorhanden.map((g) => schluessel(g.titel, g.veranstalter)));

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
			ergebnis.doppelt.push({ titel, grund: 'schon vorhanden' });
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
			notiz: text(o.notiz)
		});
	});

	return ergebnis;
}
