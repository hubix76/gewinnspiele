export type Status = 'neu' | 'teilgenommen' | 'gewonnen' | 'verloren' | 'abgelaufen' | 'ignoriert';
export type Kategorie = 'technik' | 'reise' | 'geld' | 'haushalt' | 'auto' | 'sonstiges';
export type Art = 'formular' | 'quiz' | 'kassenbon' | 'social' | 'sonstiges';
export type Rhythmus = 'einmalig' | 'taeglich' | 'woechentlich' | 'monatlich';
export type Aufwand = 'gering' | 'mittel' | 'hoch';
export type GewinnSchritt = 'benachrichtigt' | 'bestaetigt' | 'erhalten';

export interface Gewinnspiel {
	id: string;
	titel: string;
	veranstalter: string;
	preis: string | null;
	wert_eur: number | null;
	kategorie: Kategorie;
	art: Art;
	rhythmus: Rhythmus;
	link: string | null;
	quelle: string | null;
	einsendeschluss: string | null; // YYYY-MM-DD
	alias: string | null;
	werbung_pflicht: boolean;
	status: Status;
	zuletzt_teilgenommen: string | null;
	notiz: string | null;
	erstellt_am: string;
	// ab Migration 002 (koennen in aelteren Datenbanken fehlen)
	anzahl_gewinne?: number | null;
	aufwand?: Aufwand | null;
	gewinn_schritt?: GewinnSchritt | null;
	gewinn_antwort_bis?: string | null;
}

export type Entwurf = Omit<Gewinnspiel, 'id' | 'erstellt_am'> & { id?: string };

export interface Newsletter {
	id: string;
	domain: string;
	absender: string | null;
	name: string | null;
	alias: string | null;
	gewinnspiel_id: string | null;
	abmelde_link: string | null;
	abmelde_mail: string | null;
	anzahl: number;
	letzte_mail: string | null;
	status: 'aktiv' | 'abgemeldet' | 'behalten';
}

export interface AliasPost {
	id: string;
	alias: string;
	gewinnspiel_id: string | null;
	absender: string | null;
	absender_name: string | null;
	domain: string | null;
	betreff: string | null;
	empfangen_am: string | null;
	passt: boolean;
}

/** Ist das Gewinnspiel durch, sodass sich der Newsletter abbestellen laesst? */
export function gewinnspielVorbei(g: Gewinnspiel): boolean {
	if (['verloren', 'ignoriert'].includes(g.status)) return true;
	if (g.status === 'gewonnen') return g.gewinn_schritt === 'erhalten';
	return effektiverStatus(g) === 'abgelaufen';
}

/** Teilgenommen, Frist vorbei, Ergebnis steht noch aus */
export function ziehungLaeuft(g: Gewinnspiel): boolean {
	return g.status === 'teilgenommen' && istAbgelaufen(g);
}

export interface MailTreffer {
	id: string;
	gewinnspiel_id: string | null;
	empfaenger: string | null;
	absender: string | null;
	betreff: string | null;
	auszug: string | null;
	/** voller Mailtext, nur solange die Karte offen ist (supabase/010-mail-text.sql) */
	text?: string | null;
	empfangen_am: string | null;
	verdacht: string | null;
	erledigt: boolean;
	art?: 'gewinn' | 'bestaetigung';
	link?: string | null;
}

export const STATUS_LABEL: Record<Status, string> = {
	neu: 'Neu',
	teilgenommen: 'Teilgenommen',
	gewonnen: 'Gewonnen',
	verloren: 'Nicht gewonnen',
	abgelaufen: 'Abgelaufen',
	ignoriert: 'Ignoriert'
};

export const KATEGORIE_LABEL: Record<Kategorie, string> = {
	technik: 'Technik',
	reise: 'Reise',
	geld: 'Geld & Gutscheine',
	haushalt: 'Haushalt',
	auto: 'Auto',
	sonstiges: 'Sonstiges'
};

export const ART_LABEL: Record<Art, string> = {
	formular: 'Formular',
	quiz: 'Quiz',
	kassenbon: 'Kassenbon',
	social: 'Social Media',
	sonstiges: 'Sonstiges'
};

export const RHYTHMUS_LABEL: Record<Rhythmus, string> = {
	einmalig: 'Einmalig',
	taeglich: 'Täglich',
	woechentlich: 'Wöchentlich',
	monatlich: 'Monatlich'
};

/** Beschriftung fuer "erledigt" je nach Rhythmus */
export const ERLEDIGT_LABEL: Record<Rhythmus, string> = {
	einmalig: 'Erledigt',
	taeglich: 'Heute erledigt',
	woechentlich: 'Diese Woche erledigt',
	monatlich: 'Diesen Monat erledigt'
};

export const AUFWAND_LABEL: Record<Aufwand, string> = {
	gering: 'Gering (nur Formular)',
	mittel: 'Mittel (Quiz, Rätsel)',
	hoch: 'Hoch (Foto, Kreativ, Einkauf)'
};

export const GEWINN_SCHRITTE: [GewinnSchritt, string][] = [
	['benachrichtigt', 'Benachrichtigt'],
	['bestaetigt', 'Daten geschickt'],
	['erhalten', 'Erhalten']
];

/** Aufwand: eingetragen oder aus der Teilnahmeart geschaetzt */
export function aufwandVon(g: Gewinnspiel): Aufwand {
	if (g.aufwand) return g.aufwand;
	if (g.art === 'formular') return 'gering';
	if (g.art === 'kassenbon') return 'hoch';
	return 'mittel';
}

/**
 * "Lohnt sich"-Punkte: viele Gewinne, wenig Aufwand, hoher Wert.
 * Gewinne zaehlen am staerksten (Wurzel, damit 100 Gewinne nicht alles erschlagen),
 * der Wert nur logarithmisch, der Aufwand teilt.
 */
export function lohntSich(g: Gewinnspiel): number {
	const gewinne = Math.sqrt(g.anzahl_gewinne ?? 1);
	const wert = 1 + Math.log10(Math.max(10, g.wert_eur ?? 100));
	const aufwand = { gering: 1, mittel: 1.6, hoch: 2.5 }[aufwandVon(g)];
	return (gewinne * wert) / aufwand;
}

/** Offener Gewinn, bei dem noch eine Rueckmeldung faellig ist */
export function gewinnAntwortOffen(g: Gewinnspiel): boolean {
	return g.status === 'gewonnen' && g.gewinn_schritt === 'benachrichtigt';
}

// ---------- Datumshilfen ----------

export function heute(): string {
	const d = new Date();
	return toIso(d);
}

export function toIso(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const t = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${t}`;
}

/** Tage bis zum Einsendeschluss (0 = heute, negativ = vorbei) */
export function tageBis(datum: string | null): number | null {
	if (!datum) return null;
	const a = new Date(heute() + 'T00:00:00');
	const b = new Date(datum + 'T00:00:00');
	return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function istAbgelaufen(g: Gewinnspiel): boolean {
	const t = tageBis(g.einsendeschluss);
	return t !== null && t < 0;
}

/** Status, wie er angezeigt wird: offene Gewinnspiele nach Fristende gelten als abgelaufen */
export function effektiverStatus(g: Gewinnspiel): Status {
	if ((g.status === 'neu' || g.status === 'teilgenommen') && istAbgelaufen(g)) {
		return g.status === 'neu' ? 'abgelaufen' : 'teilgenommen';
	}
	return g.status;
}

/** Wiederholbare Gewinnspiele, bei denen heute (bzw. diese Woche, diesen Monat) noch keine Teilnahme war */
export function heuteFaellig(g: Gewinnspiel): boolean {
	if (g.rhythmus === 'einmalig') return false;
	if (!(g.status === 'neu' || g.status === 'teilgenommen')) return false;
	if (istAbgelaufen(g)) return false;
	if (!g.zuletzt_teilgenommen) return true;
	// monatlich: neue Teilnahme ab dem Monatsersten (die Verlosung ist jeweils am Monatsende)
	if (g.rhythmus === 'monatlich') return g.zuletzt_teilgenommen.slice(0, 7) < heute().slice(0, 7);
	const seit = -(tageBis(g.zuletzt_teilgenommen) ?? 0);
	return g.rhythmus === 'taeglich' ? seit >= 1 : seit >= 7;
}

export function formatDatum(datum: string | null): string {
	if (!datum) return '';
	const [y, m, d] = datum.split('-');
	return `${d}.${m}.${y.slice(2)}`;
}

export function formatEuro(n: number | null): string {
	if (n === null || n === undefined) return '';
	return n.toLocaleString('de-DE') + ' €';
}
