export type Status = 'neu' | 'teilgenommen' | 'gewonnen' | 'verloren' | 'abgelaufen' | 'ignoriert';
export type Kategorie = 'technik' | 'reise' | 'geld' | 'haushalt' | 'auto' | 'sonstiges';
export type Art = 'formular' | 'quiz' | 'kassenbon' | 'social' | 'sonstiges';
export type Rhythmus = 'einmalig' | 'taeglich' | 'woechentlich';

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
}

export type Entwurf = Omit<Gewinnspiel, 'id' | 'erstellt_am'> & { id?: string };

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
	woechentlich: 'Wöchentlich'
};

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

/** Wiederholbare Gewinnspiele, bei denen heute (bzw. diese Woche) noch keine Teilnahme war */
export function heuteFaellig(g: Gewinnspiel): boolean {
	if (g.rhythmus === 'einmalig') return false;
	if (!(g.status === 'neu' || g.status === 'teilgenommen')) return false;
	if (istAbgelaufen(g)) return false;
	if (!g.zuletzt_teilgenommen) return true;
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
