// Erkennt Gewinnbenachrichtigungen und verdaechtige Fake-Gewinne. Bewusst einfache, nachvollziehbare Regeln.
import type { Gewinnspiel } from '../src/lib/model.ts';
import { slug } from '../src/lib/alias.ts';

// "Bitte bestaetigen"-Mails (Teilnahme oder Newsletter per Double-Opt-in)
const BESTAETIGUNG = [
	/bitte\s+bestätig/iu,
	/bestätige\s+(?:deine|ihre|jetzt)/iu,
	/bestätigen\s+sie\s+(?:ihre|jetzt|bitte)/iu,
	/(?:teilnahme|anmeldung|e-?mail-?adresse|registrierung)\s+(?:zu\s+)?bestätigen/iu,
	/\b(?:confirm|verify)\s+your\s+(?:email|subscription|entry|participation)/i,
	/double[-\s]?opt[-\s]?in/i
];
// Hinweis, dass es nur eine Bestaetigung ist, die schon erledigt wurde
const SCHON_BESTAETIGT = [/vielen dank für (?:ihre|deine) bestätigung/iu, /erfolgreich bestätigt/iu, /\bwillkommen\b/i];

/** Bestaetigungslink aus HTML oder Text herausfischen */
export function bestaetigungsLink(html: string, text: string): string | null {
	const links: { url: string; text: string }[] = [];
	for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
		links.push({ url: m[1].replace(/&amp;/g, '&'), text: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() });
	}
	for (const m of text.matchAll(/https?:\/\/[^\s<>")\]]+/g)) links.push({ url: m[0], text: '' });
	const gut = /bestätig|bestaetig|confirm|verif|opt-?in|activate|aktivier|doi|subscribe\/confirm/iu;
	const schlecht = /abmelden|unsubscribe|abbestell|datenschutz|impressum|privacy|mailto:/i;
	const kandidat =
		links.find((l) => gut.test(l.text) && !schlecht.test(l.url + l.text)) ??
		links.find((l) => gut.test(l.url) && !schlecht.test(l.url));
	return kandidat?.url.startsWith('http') ? kandidat.url : null;
}

export interface Mail {
	empfaenger: string[]; // alle An/Cc-Adressen, klein geschrieben
	absender: string; // Adresse, klein geschrieben
	absenderName: string;
	betreff: string;
	text: string;
	html?: string;
	/** Mail hat einen Abmeldelink, ist also ein Newsletter */
	newsletter?: boolean;
	datum?: Date;
}

export interface Bewertung {
	gewinn: boolean;
	/** sah nach Gewinn aus, ist aber Newsletter-Werbung fuer ein noch laufendes Gewinnspiel */
	nurWerbung: boolean;
	/** eindeutige Absage zu einem bekannten Gewinnspiel */
	absage: boolean;
	/** Bestaetigungs-Mail (Double-Opt-in), die noch angeklickt werden muss */
	bestaetigung: boolean;
	bestaetigungsLink: string | null;
	verdacht: string | null;
	gewinnspiel: Gewinnspiel | null;
	alias: string | null;
	/** Gewinnspiel, dem der Empfaenger-Alias gehoert (nur ueber den Alias, nicht ueber den Absender) */
	aliasGewinnspiel: Gewinnspiel | null;
}

// Starke Signale fuer eine echte Benachrichtigung (Vergangenheit/Ergebnis, nicht Werbung "jetzt gewinnen")
const GEWINN = [
	/\bsie haben\b[^.!?\n]{0,60}\bgewonnen\b/i,
	/\bdu hast\b[^.!?\n]{0,60}\bgewonnen\b/i,
	/\bihr habt\b[^.!?\n]{0,60}\bgewonnen\b/i,
	/\bgewinnbenachrichtigung\b/i,
	/\bgewinner(?:in)?\b[^.!?\n]{0,40}\b(?:sind sie|bist du|ermittelt|ausgelost|gezogen)\b/i,
	/\bals gewinner(?:in)?\b/i,
	/\b(?:sie|du) (?:wurden|wurdest|sind|bist) (?:als gewinner\w*|unter den gewinnern|ausgelost|gezogen)\b/i,
	/\bherzlichen glückwunsch\b[^.!?\n]{0,80}\b(?:gewinn|gewonnen|gewinnspiel|verlosung)\b/i,
	/\bihr gewinn\b/i,
	/\bdein gewinn\b/i
];

// Davon eindeutig an den Empfaenger gerichtet. "Ihr Gewinn" oder "als Gewinner" steht auch in Werbung.
const GEWINN_KLAR = [
	/\b(?:sie haben|du hast|ihr habt)\b[^.!?\n]{0,60}\bgewonnen\b/i,
	/\bgewinner(?:in)?\b[^.!?\n]{0,40}\b(?:sind sie|bist du)\b/i,
	/\b(?:sie|du) (?:wurden|wurdest|sind|bist) (?:als gewinner\w*|unter den gewinnern|ausgelost|gezogen)\b/i,
	/\bherzlichen glückwunsch\b/i
];

/** Newsletter zu einem einmaligen Gewinnspiel, das am Tag der Mail noch lief: da kann noch niemand gezogen sein */
function werbungFuerLaufendes(mail: Mail, inhalt: string, g: Gewinnspiel | null): boolean {
	if (!mail.newsletter || !g || g.rhythmus !== 'einmalig' || !g.einsendeschluss) return false;
	const tag = (mail.datum ?? new Date()).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
	if (g.einsendeschluss < tag) return false;
	return !GEWINN.some((r) => r.test(mail.betreff)) && !GEWINN_KLAR.some((r) => r.test(inhalt));
}

// Absagen ("leider nicht gewonnen")
const ABSAGE = [/\bnicht gewonnen\b/i, /\bleider\b[^.!?\n]{0,80}\b(?:kein|nicht)\b/i];
// Starke Absage-Formulierungen, die einen Eintrag auf "nicht gewonnen" setzen duerfen
const ABSAGE_STARK = [
	/\b(?:sie|du) (?:haben|hast) (?:leider )?(?:diesmal |dieses mal )?nicht gewonnen\b/i,
	/\bleider (?:nicht|kein(?:e|en)?) (?:unter den |zu den )?gewinner/i,
	/\b(?:sind|bist) (?:sie|du) (?:leider )?nicht (?:unter den |bei den |einer der )?gewinner/i,
	/\bleider (?:sind|bist|waren|warst) (?:sie|du) nicht (?:unter den |bei den )?gewinner/i,
	/\bdiesmal (?:leider )?kein glück\b/iu,
	/\bdie gewinner (?:wurden|sind) (?:bereits )?(?:ermittelt|ausgelost|gezogen)[^.!?\n]{0,80}\bleider\b/i
];
const GEWINNSPIEL_BEZUG = /gewinnspiel|verlosung|auslosung|preisausschreiben|adventskalender/i;

// Typische Werbung, die das Wort "gewinnen" enthaelt
const WERBUNG = [/\bjetzt (?:mitmachen|gewinnen|teilnehmen)\b/i, /\bgewinnchance\b/i, /\bnewsletter abbestellen\b/i];

// Typische Fake-Gewinn-Merkmale
const BETRUG: [RegExp, string][] = [
	[/\b(?:bearbeitungs|versand|service|freischalt|zoll|notar)gebühr/i, 'verlangt eine Gebühr'],
	[/(?:überweis|iban\b|kontonummer|kreditkarte|paysafecard|guthabenkarte|gutscheinkarte|bitcoin)/iu, 'fragt nach Zahlungs- oder Kontodaten'],
	[/\b(?:passwort|tan|pin)\b/i, 'fragt nach Zugangsdaten'],
	[/\b(?:0900|0137|0180)\d*/i, 'nennt eine kostenpflichtige Nummer'],
	[/\binnerhalb (?:von )?(?:24|48) stunden\b/i, 'setzt unter Zeitdruck'],
	[/\b(?:lotterie|jackpot|million(?:en)? euro|eu-?lotterie|gewinnspielzentrale)\b/i, 'typische Lotterie-Masche']
];

export function bewerten(mail: Mail, liste: Gewinnspiel[], aliasDomain: string): Bewertung {
	const inhalt = `${mail.betreff}\n${mail.text}`.slice(0, 20000);
	const treffer = GEWINN.some((r) => r.test(inhalt));
	const werbung = WERBUNG.filter((r) => r.test(inhalt)).length;
	// Werbung nur ausschliessen, wenn das Gewinnsignal nicht im Betreff steht
	const absage = ABSAGE.some((r) => r.test(inhalt));
	const gewinnSignal = treffer && !absage && !(werbung >= 2 && !GEWINN.some((r) => r.test(mail.betreff)));

	const alias = mail.empfaenger.find((a) => a.endsWith('@' + aliasDomain)) ?? null;
	const nachAlias = alias ? liste.find((g) => g.alias?.toLowerCase() === alias) : undefined;
	const absenderDomain = mail.absender.split('@')[1] ?? '';
	const nachAbsender = liste.find((g) => {
		const s = slug(g.veranstalter);
		return s.length >= 4 && (absenderDomain.replace(/[^a-z0-9]/g, '').includes(s) || slug(mail.absenderName).includes(s));
	});
	const gewinnspiel = nachAlias ?? nachAbsender ?? null;
	const nurWerbung = gewinnSignal && werbungFuerLaufendes(mail, inhalt, gewinnspiel);
	const gewinn = gewinnSignal && !nurWerbung;

	let verdacht: string | null = null;
	if (gewinn) {
		const gruende = BETRUG.filter(([r]) => r.test(inhalt)).map(([, g]) => g);
		if (!gewinnspiel) gruende.unshift(alias ? 'an einen Alias, zu dem kein Gewinnspiel passt' : 'nicht an einen Gewinnspiel-Alias');
		if (gruende.length) verdacht = gruende.slice(0, 3).join(', ');
	}

	const bestaetigung =
		!gewinn && BESTAETIGUNG.some((r) => r.test(mail.betreff + '\n' + mail.text.slice(0, 3000))) && !SCHON_BESTAETIGT.some((r) => r.test(mail.betreff));
	const link = bestaetigung ? bestaetigungsLink(mail.html ?? '', mail.text) : null;

	const absageStark =
		!gewinn && !!gewinnspiel && GEWINNSPIEL_BEZUG.test(inhalt) && ABSAGE_STARK.some((r) => r.test(inhalt));

	return { gewinn, nurWerbung, absage: absageStark, bestaetigung, bestaetigungsLink: link, verdacht, gewinnspiel, alias, aliasGewinnspiel: nachAlias ?? null };
}

/** Registrierbare Domain ("news.hotel-xy.de" -> "hotel-xy.de") */
export function domainKern(host: string): string {
	const teile = host.toLowerCase().replace(/^www\./, '').split('.');
	const zweistufig = /^(co|com|org|net)\.[a-z]{2}$/.test(teile.slice(-2).join('.'));
	return teile.slice(zweistufig ? -3 : -2).join('.');
}

const hostVon = (url: string | null | undefined) => {
	try {
		return url ? domainKern(new URL(url.startsWith('http') ? url : 'https://' + url).hostname) : '';
	} catch {
		return '';
	}
};

/** Passt der Absender (oder ein Link aus der Mail) zum Veranstalter des Gewinnspiels? */
export function absenderPasst(
	g: Gewinnspiel,
	absender: string,
	absenderName: string,
	link: string | null = null,
	mailLinks: string[] = []
): boolean {
	const absDomain = domainKern(absender.split('@')[1] ?? '');
	const stamm = absDomain.split('.')[0].replace(/[^a-z0-9]/g, '');
	const s = slug(g.veranstalter);
	const name = slug(absenderName.split(/\s[-|–:]\s/)[0]);
	const aliasLokal = (g.alias ?? '').split('@')[0].toLowerCase();
	const texte = [s, aliasLokal, slug(g.titel), slug(g.preis ?? '')].join(' ');
	const veranstalterDomains = new Set([hostVon(g.link), hostVon(g.quelle)].filter(Boolean));
	let prefix = 0;
	while (prefix < stamm.length && stamm[prefix] === aliasLokal[prefix]) prefix++;
	return (
		veranstalterDomains.has(absDomain) ||
		(s.length >= 4 && (absDomain.replace(/[^a-z0-9]/g, '').includes(s) || name.includes(s))) ||
		// Absender-Domain steckt in Veranstalter, Alias oder Titel (falstaff.com -> "Falstaff Travel")
		(stamm.length >= 5 && texte.includes(stamm)) ||
		prefix >= 5 ||
		// Absendername steckt im Veranstalter ("Anderswo" -> "Wir sind anderswo")
		(name.length >= 5 && s.includes(name)) ||
		(!!link && veranstalterDomains.has(hostVon(link))) ||
		// Versanddienst (z. B. HubSpot), aber die Mail verlinkt auf die Seite des Veranstalters
		mailLinks.some((l) => veranstalterDomains.has(hostVon(l)))
	);
}

export type BestaetigungsPruefung =
	| { ergebnis: 'ok'; gewinnspiel: Gewinnspiel }
	| { ergebnis: 'fremd'; gewinnspiel: Gewinnspiel; grund: string }
	| { ergebnis: 'ignorieren'; grund: string };

/**
 * Bestaetigungs-Mails nur durchlassen, wenn
 * 1. sie an den Alias eines Gewinnspiels aus der App gehen,
 * 2. du dort laut App teilgenommen hast und
 * 3. Absender oder Bestaetigungslink zum Veranstalter passen.
 * Passt 1+2, aber nicht 3, schreibt eine fremde Firma an den Alias: Warnung statt Bestaetigen.
 */
export function bestaetigungPruefen(
	b: Bewertung,
	absender: string,
	absenderName: string
): BestaetigungsPruefung {
	const g = b.aliasGewinnspiel;
	if (!b.alias) return { ergebnis: 'ignorieren', grund: 'nicht an einen Gewinnspiel-Alias' };
	if (!g) return { ergebnis: 'ignorieren', grund: `an ${b.alias}, dazu gibt es kein Gewinnspiel in der App` };
	const teilgenommen = ['teilgenommen', 'gewonnen', 'verloren'].includes(g.status) || !!g.zuletzt_teilgenommen;
	if (!teilgenommen) return { ergebnis: 'ignorieren', grund: `„${g.titel}“ ist in der App noch nicht als teilgenommen markiert` };

	if (absenderPasst(g, absender, absenderName, b.bestaetigungsLink)) return { ergebnis: 'ok', gewinnspiel: g };
	return {
		ergebnis: 'fremd',
		gewinnspiel: g,
		grund: `Absender ${absender} passt nicht zu „${g.veranstalter}“. Deine Alias-Adresse wurde vermutlich weitergegeben oder woanders eingetragen. Nicht bestätigen.`
	};
}

/** List-Unsubscribe-Kopfzeile auswerten: Web-Link und/oder Abmelde-Adresse */
export function abmeldung(header: string | undefined | null): { link: string | null; mail: string | null } {
	if (!header) return { link: null, mail: null };
	const teile = [...String(header).matchAll(/<([^>]+)>/g)].map((m) => m[1].trim());
	return {
		link: teile.find((t) => /^https?:\/\//i.test(t)) ?? null,
		mail: teile.find((t) => /^mailto:/i.test(t)) ?? null
	};
}

/** Abmeldelink im Mailtext suchen, falls die Kopfzeile fehlt (Fusszeile "abmelden", "abbestellen" ...) */
export function abmeldeLinkImText(html: string, text: string): string | null {
	const links: { url: string; text: string }[] = [];
	for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
		links.push({ url: m[1].replace(/&amp;/g, '&'), text: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() });
	}
	for (const m of text.matchAll(/https?:\/\/[^\s<>")\]]+/g)) links.push({ url: m[0], text: '' });
	const abmelden = /abmelden|abbestellen|austragen|unsubscribe|opt-?out|newsletter (?:kündigen|beenden)/iu;
	const treffer =
		links.find((l) => abmelden.test(l.text) && /^https?:/i.test(l.url)) ??
		links.find((l) => /unsubscribe|abmeld|abbestell|optout|opt-out/i.test(l.url) && /^https?:/i.test(l.url));
	return treffer?.url ?? null;
}

// ---------- Gewinnspiel-Hinweise in Newslettern ----------

export interface Hinweis {
	url: string;
	linkText: string;
	/** Text rund um den Link (fuer Frist und Reise-Bezug) */
	umfeld: string;
	einsendeschluss: string | null;
	reise: boolean;
}

const HINWEIS_TEXT = /gewinnspiel|verlos|zu gewinnen|jetzt gewinnen|gewinnen sie|gewinne (?:eine?n?|\d)|mitmachen und gewinnen|adventskalender|adventkalender|preisausschreiben|gewinnchance/iu;
const HINWEIS_URL = /gewinnspiel|verlosung|adventskalender|adventkalender|giveaway|gewinnen|preisausschreiben|competition|sweepstake/i;
export const KEIN_HINWEIS = /preferences|einstellungen|profil|manage|subscription|teilnahmebedingung|datenschutz|impressum|abmeld|abbestell|unsubscribe|gewinner(?:innen)?\b|privacy|agb|mailto:|facebook\.com|instagram\.com|tiktok\.com|youtube\.com|pinterest\./iu;
export const REISE_BEZUG = /\b(?:hotel|resort|übernachtung|nächte|nacht für|urlaub|reise|kurzurlaub|wellness|ferien|kreuzfahrt|flug|aufenthalt|auszeit|chalet|suite)\w*/iu;

export { fristenFinden, fristFinden } from '../src/lib/frist.ts';
import { fristenFinden, fristFinden } from '../src/lib/frist.ts';

const ohneTags = (s: string) =>
	s.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Links auf Gewinnspiele in einem Newsletter finden (hoechstens 3 je Mail) */
export function gewinnspielHinweise(html: string, text: string): Hinweis[] {
	const gefunden: Hinweis[] = [];
	const gesehen = new Set<string>();
	const quellen: { url: string; linkText: string; vorher: string; nachher: string }[] = [];
	for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
		const i = m.index ?? 0;
		quellen.push({
			url: m[1].replace(/&amp;/g, '&').trim(),
			linkText: ohneTags(m[2]),
			vorher: ohneTags(html.slice(Math.max(0, i - 3000), i)).slice(-400),
			nachher: ohneTags(html.slice(i + m[0].length, i + m[0].length + 1500)).slice(0, 150)
		});
	}
	if (!html) {
		for (const m of text.matchAll(/https?:\/\/[^\s<>")\]]+/g)) {
			const i = m.index ?? 0;
			quellen.push({ url: m[0], linkText: '', vorher: text.slice(Math.max(0, i - 400), i).replace(/\s+/g, ' '), nachher: text.slice(i + m[0].length, i + m[0].length + 150).replace(/\s+/g, ' ') });
		}
	}
	for (const q of quellen) {
		if (!/^https?:\/\//i.test(q.url) || KEIN_HINWEIS.test(q.url + ' ' + q.linkText)) continue;
		// Linktext oder Adresse muss klar aufs Gewinnspiel zeigen; Umfeld allein reicht nur bei "Jetzt teilnehmen"-Knöpfen
		const naheText = `${q.vorher} ${q.linkText} ${q.nachher}`;
		const knopf = /^(?:jetzt |hier )?(?:teilnehmen|mitmachen|mitspielen|zum gewinnspiel|türchen öffnen|gewinnen)\b/iu.test(q.linkText);
		if (!HINWEIS_TEXT.test(q.linkText) && !HINWEIS_URL.test(q.url) && !(knopf && HINWEIS_TEXT.test(naheText))) continue;
		if (gesehen.has(q.url)) continue;
		gesehen.add(q.url);
		gefunden.push({
			url: q.url,
			linkText: q.linkText,
			umfeld: naheText,
			// Frist moeglichst nah am Link: kurz davor, kurz danach, dann weiter davor
			einsendeschluss: fristenFinden(q.vorher.slice(-80)).at(-1) ?? fristFinden(q.nachher) ?? fristenFinden(q.vorher).at(-1) ?? null,
			reise: REISE_BEZUG.test(q.linkText + ' ' + naheText)
		});
		if (gefunden.length >= 3) break;
	}
	return gefunden;
}

/** Adresse fuer Dublettenvergleich: ohne Protokoll, www, Parameter, Anker, Schraegstrich am Ende */
export function linkSchluessel(url: string | null | undefined): string {
	if (!url) return '';
	try {
		const u = new URL(url);
		return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '')).toLowerCase();
	} catch {
		return url.toLowerCase();
	}
}

/** Tracking-Parameter (utm_, Hubspot, Bloomreach ...) aus einer Adresse entfernen */
export function ohneTracking(url: string): string {
	try {
		const u = new URL(url);
		for (const k of [...u.searchParams.keys()])
			if (/^(?:utm_|_hs|hsenc|hsmi|xnpe_|mc_|fbclid|gclid|ecid|sc_|trk|cmp|wt_)/i.test(k)) u.searchParams.delete(k);
		return u.toString();
	} catch {
		return url;
	}
}
