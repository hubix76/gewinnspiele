// Liest aus dem HTML einer Gewinnspielseite die wichtigsten Angaben heraus.
// Laeuft im Cloudflare Worker (/api/vorschau), bewusst einfache, nachvollziehbare Regeln.
import type { Art, Entwurf, Kategorie, Rhythmus } from './model.ts';
import { fristenFinden } from './frist.ts';

export type Vorschau = Partial<
	Pick<Entwurf, 'titel' | 'veranstalter' | 'preis' | 'wert_eur' | 'kategorie' | 'art' | 'rhythmus' | 'einsendeschluss' | 'quelle' | 'werbung_pflicht' | 'anzahl_gewinne' | 'notiz'>
>;

function entities(s: string): string {
	return s
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;|&apos;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&shy;/g, '')
		.replace(/&ndash;|&mdash;/g, '-')
		.replace(/&euro;/g, '€')
		.replace(/&auml;/g, 'ä').replace(/&ouml;/g, 'ö').replace(/&uuml;/g, 'ü')
		.replace(/&Auml;/g, 'Ä').replace(/&Ouml;/g, 'Ö').replace(/&Uuml;/g, 'Ü').replace(/&szlig;/g, 'ß')
		.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
		.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function meta(html: string, name: string): string | null {
	const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i');
	const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, 'i');
	const m = html.match(re1) ?? html.match(re2);
	return m ? entities(m[1]).trim() || null : null;
}

export function seitenText(html: string): string {
	return entities(
		html
			.replace(/<(script|style|noscript|svg|nav|footer)[\s\S]*?<\/\1>/gi, ' ')
			.replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n')
			.replace(/<[^>]+>/g, ' ')
	)
		.replace(/[ \t]+/g, ' ')
		.replace(/\n\s*\n+/g, '\n')
		.trim();
}

const REISE = /\b(?:hotel|resort|übernachtung|nächte|urlaub|reise|kurzurlaub|wellness|ferien|kreuzfahrt|flug|aufenthalt|auszeit|chalet|suite)\w*/iu;
const AUTO = /\b(?:auto|neuwagen|pkw|suv|bmw|mercedes|vw|volkswagen|audi|opel|renault|cupra|smart|tesla|e-auto|elektroauto)\b/iu;
const TECHNIK = /\b(?:smartphone|iphone|tablet|ipad|laptop|notebook|fernseher|tv|playstation|ps5|xbox|kopfhörer|kamera|konsole)\b/iu;
const GELD = /\b(?:bargeld|gutschein|einkaufsgutschein|guthaben|euro in bar|wunschgutschein)\b/iu;
const HAUSHALT = /\b(?:kaffeevollautomat|küchenmaschine|staubsauger|thermomix|mixer|grill|waschmaschine|möbel)\b/iu;

function kategorieRaten(text: string): Kategorie {
	if (REISE.test(text)) return 'reise';
	if (AUTO.test(text)) return 'auto';
	if (TECHNIK.test(text)) return 'technik';
	if (HAUSHALT.test(text)) return 'haushalt';
	if (GELD.test(text)) return 'geld';
	return 'sonstiges';
}

/** "Wir verlosen 2 Nächte ...", "Zu gewinnen gibt es ...", "Gewinnen Sie ..." */
function preisFinden(roh: string): string | null {
	// Abkuerzungspunkte schuetzen, damit "inkl. Fruehstueck" nicht als Satzende gilt
	const text = roh.replace(/\b(inkl|ca|zzgl|bzw|evtl|z\.\s?b|u\.\s?a|max|min|Nr|Std|Pers|DZ|HP|VP)\./gi, '$1§');
	const muster = [
		/(?:zu gewinnen gibt es|zu gewinnen ist|wir verlosen|verlost werden|verlost wird|wir vergeben)\s*:?\s*([^\n.!?]{8,160})/iu,
		/(?:gewinnen sie|gewinne|gewinnt)\s+(?!mit|jetzt|hier|und|bei)([^\n.!?]{8,160})/iu,
		/(?:der gewinn|ihr gewinn|dein gewinn|hauptgewinn|hauptpreis)\s*:?\s*([^\n.!?]{8,160})/iu,
		/gewinn\w*\s*:\s*([^\n.!?]{8,160})/iu
	];
	for (const m of muster) {
		const t = text.match(m)?.[1]?.trim();
		if (t) return t.replace(/§/g, '.').replace(/\s*[,;:]\s*$/, '').replace(/\s+/g, ' ').slice(0, 160);
	}
	return null;
}

function wertFinden(text: string): number | null {
	const m =
		text.match(/(?:im (?:gesamt)?wert von|gewinnwert|wert:?)\s*(?:ca\.?|rund|über|bis zu)?\s*(?:€|eur)?\s*([\d.]+(?:,\d{2})?)\s*(?:€|euro|eur)?/iu) ??
		text.match(/(?:gutschein|reise|aufenthalt)[^\n.]{0,40}?([\d.]{3,})(?:,\d{2})?\s*(?:€|euro)/iu);
	if (!m) return null;
	const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
	return Number.isFinite(n) && n >= 10 && n <= 500000 ? Math.round(n) : null;
}

function anzahlFinden(text: string): number | null {
	const m = text.match(/\b(\d{1,4})\s*(?:x|×|mal)\s+/i) ?? text.match(/(?:verlosen|vergeben)\s+(?:wir\s+)?(\d{1,4})\s/i);
	const n = m ? Number(m[1]) : NaN;
	return n >= 1 && n <= 5000 ? n : null;
}

function artRaten(text: string): Art {
	if (/kassenbon|kassenzettel|kaufbeleg|aktionscode|code aus der packung/iu.test(text)) return 'kassenbon';
	if (/gewinnfrage|quiz|lösungswort|rätsel|beantworte|beantworten sie|richtige antwort/iu.test(text)) return 'quiz';
	if (/instagram|facebook|kommentier|markiere|folge uns|liken/iu.test(text) && !/formular|teilnahmeformular/iu.test(text)) return 'social';
	return 'formular';
}

function rhythmusRaten(text: string): Rhythmus {
	if (/adventskalender|adventkalender|täglich (?:neu|teilnehmen|mitmachen|ein türchen)|jeden tag (?:neu|ein)/iu.test(text)) return 'taeglich';
	if (/jede woche|wöchentlich|woche für woche/iu.test(text)) return 'woechentlich';
	if (/jeden monat|monatlich|einmal im monat/iu.test(text)) return 'monatlich';
	return 'einmalig';
}

function werbungPflicht(text: string): boolean {
	return (
		/(?:voraussetzung|bedingung|erforderlich|notwendig|pflicht)[^.\n]{0,80}(?:newsletter|werbe|werbliche)/iu.test(text) ||
		/(?:newsletter|werbe\w*)[^.\n]{0,80}(?:voraussetzung|erforderlich|notwendig|pflicht)/iu.test(text) ||
		/teilnahme (?:erfolgt )?(?:durch|über|per) (?:die )?(?:anmeldung|registrierung) (?:zum|für den) newsletter/iu.test(text)
	);
}

/** Frist: zuerst bei Schluesselwoertern wie "Teilnahmeschluss", sonst die erste Nennung mit "bis" */
function fristWaehlen(text: string, heute: Date): string | null {
	const schluss = text.match(/(?:teilnahmeschluss|einsendeschluss|teilnahme bis|endet am|läuft bis|aktionszeitraum[^.\n]{0,60}bis)[^\n]{0,60}/iu);
	if (schluss) {
		const d = fristenFinden('bis ' + schluss[0].replace(/^[^\d]*?(?=\d)/, ''), heute)[0] ?? fristenFinden(schluss[0], heute)[0];
		if (d) return d;
	}
	const heuteIso = heute.toISOString().slice(0, 10);
	return fristenFinden(text, heute).find((d) => d >= heuteIso) ?? null;
}

function veranstalterAus(html: string, host: string): string {
	const site = meta(html, 'og:site_name');
	if (site && site.length <= 60) return site;
	// "Titel | Firma" oder "Titel - Firma"
	const titel = entities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim();
	const teil = titel.split(/\s[|–—-]\s/).pop()?.trim();
	if (teil && teil !== titel && teil.length <= 50) return teil;
	const name = host.replace(/^www\./, '').split('.').slice(-2, -1)[0] ?? host;
	return name.charAt(0).toUpperCase() + name.slice(1);
}

function titelAus(html: string, text: string): string | null {
	const og = meta(html, 'og:title');
	const h1 = entities(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, ' ') ?? '').replace(/\s+/g, ' ').trim();
	const titel = entities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim();
	const kandidat = [h1, og, titel].find((t) => t && t.length >= 6 && /gewinn|verlos|advent|preis|auszeit|reise/iu.test(t)) ?? og ?? h1 ?? titel;
	if (!kandidat) return text.split('\n')[0]?.slice(0, 120) || null;
	return kandidat.split(/\s[|–—]\s/)[0].trim().slice(0, 120);
}

/** Wertet eine Seite aus. Nur Felder mit einem brauchbaren Ergebnis werden gesetzt. */
export function seiteAuswerten(html: string, url: string, heute = new Date()): Vorschau {
	const host = (() => {
		try {
			return new URL(url).hostname.replace(/^www\./, '');
		} catch {
			return '';
		}
	})();
	const text = seitenText(html).slice(0, 60000);
	const beschreibung = meta(html, 'og:description') ?? meta(html, 'description') ?? '';
	const gesamt = `${beschreibung}\n${text}`;
	const v: Vorschau = {};

	const titel = titelAus(html, text);
	if (titel) v.titel = titel;
	v.veranstalter = veranstalterAus(html, host);
	if (host) v.quelle = host;

	const preis = preisFinden(gesamt);
	if (preis) v.preis = preis;
	const wert = wertFinden(gesamt);
	if (wert) v.wert_eur = wert;
	const anzahl = preis ? anzahlFinden(preis) : null;
	if (anzahl && anzahl > 1) v.anzahl_gewinne = anzahl;

	v.kategorie = kategorieRaten(`${titel ?? ''}\n${preis ?? ''}\n${beschreibung}`) !== 'sonstiges'
		? kategorieRaten(`${titel ?? ''}\n${preis ?? ''}\n${beschreibung}`)
		: kategorieRaten(gesamt.slice(0, 4000));
	v.art = artRaten(gesamt);
	v.rhythmus = rhythmusRaten(`${titel ?? ''}\n${gesamt.slice(0, 6000)}`);
	const frist = fristWaehlen(gesamt, heute);
	if (frist) v.einsendeschluss = frist;
	v.werbung_pflicht = werbungPflicht(gesamt);

	const hinweise: string[] = [];
	if (/nur (?:für|in) (?:österreich|der schweiz)|wohnsitz in (?:österreich|der schweiz)/iu.test(gesamt) && !/deutschland/iu.test(gesamt))
		hinweise.push('Achtung: evtl. nur Österreich/Schweiz');
	if (/kauf(?:beleg|nachweis)|mit dem kauf|beim kauf|kaufzwang/iu.test(gesamt) && !/ohne kauf|kein kauf/iu.test(gesamt))
		hinweise.push('Prüfen: evtl. Kauf nötig');
	if (hinweise.length) v.notiz = hinweise.join('. ');
	return v;
}
