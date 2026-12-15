// Erkennt Gewinnbenachrichtigungen und verdaechtige Fake-Gewinne. Bewusst einfache, nachvollziehbare Regeln.
import type { Gewinnspiel } from '../src/lib/model.ts';
import { slug } from '../src/lib/alias.ts';

export interface Mail {
	empfaenger: string[]; // alle An/Cc-Adressen, klein geschrieben
	absender: string; // Adresse, klein geschrieben
	absenderName: string;
	betreff: string;
	text: string;
}

export interface Bewertung {
	gewinn: boolean;
	verdacht: string | null;
	gewinnspiel: Gewinnspiel | null;
	alias: string | null;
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

// Absagen ("leider nicht gewonnen")
const ABSAGE = [/\bnicht gewonnen\b/i, /\bleider\b[^.!?\n]{0,80}\b(?:kein|nicht)\b/i];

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
	const gewinn = treffer && !absage && !(werbung >= 2 && !GEWINN.some((r) => r.test(mail.betreff)));

	const alias = mail.empfaenger.find((a) => a.endsWith('@' + aliasDomain)) ?? null;
	const nachAlias = alias ? liste.find((g) => g.alias?.toLowerCase() === alias) : undefined;
	const absenderDomain = mail.absender.split('@')[1] ?? '';
	const nachAbsender = liste.find((g) => {
		const s = slug(g.veranstalter);
		return s.length >= 4 && (absenderDomain.replace(/[^a-z0-9]/g, '').includes(s) || slug(mail.absenderName).includes(s));
	});
	const gewinnspiel = nachAlias ?? nachAbsender ?? null;

	let verdacht: string | null = null;
	if (gewinn) {
		const gruende = BETRUG.filter(([r]) => r.test(inhalt)).map(([, g]) => g);
		if (!gewinnspiel) gruende.unshift(alias ? 'an einen Alias, zu dem kein Gewinnspiel passt' : 'nicht an einen Gewinnspiel-Alias');
		if (gruende.length) verdacht = gruende.slice(0, 3).join(', ');
	}

	return { gewinn, verdacht, gewinnspiel, alias };
}
