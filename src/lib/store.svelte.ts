import { supabase, supabaseConfigured } from './supabase.ts';
import type { AliasPost, Entwurf, Gewinnspiel, MailTreffer, Newsletter } from './model.ts';
import { demoDaten } from './demo.ts';

/** Ohne Supabase-Zugangsdaten laeuft die App im Demo-Modus mit Beispieldaten im Browser. */
export const demoModus = !supabaseConfigured;

class GewinnspielStore {
	liste = $state<Gewinnspiel[]>([]);
	laedt = $state(false);
	/** Zuletzt ueber "Teilnehmen" geoeffnetes Gewinnspiel, fuer die Rueckfrage beim Zurueckkommen */
	geoeffnet = $state<string | null>(null);
	/** Moegliche Gewinnbenachrichtigungen aus dem Postfach, noch nicht bearbeitet */
	treffer = $state<MailTreffer[]>([]);

	async ladeTreffer() {
		if (demoModus) {
			try {
				this.treffer = JSON.parse(localStorage.getItem('gewinn-demo-treffer') ?? '[]');
			} catch {
				/* egal */
			}
			return;
		}
		const { data, error } = await supabase
			.from('mail_treffer')
			.select('*')
			.eq('erledigt', false)
			.order('empfangen_am', { ascending: false });
		// Tabelle fehlt noch (Postfach-Auswertung nicht eingerichtet): still ignorieren
		if (!error) this.treffer = data as MailTreffer[];
	}

	newsletter = $state<Newsletter[]>([]);

	async ladeNewsletter() {
		if (demoModus) {
			try {
				this.newsletter = JSON.parse(localStorage.getItem('gewinn-demo-newsletter') ?? '[]');
			} catch {
				/* egal */
			}
			return;
		}
		const { data, error } = await supabase.from('newsletter').select('*').eq('status', 'aktiv');
		if (!error) this.newsletter = data as Newsletter[];
	}

	async newsletterSetzen(id: string, status: 'abgemeldet' | 'behalten') {
		this.newsletter = this.newsletter.filter((n) => n.id !== id);
		if (!demoModus) await supabase.from('newsletter').update({ status }).eq('id', id);
	}

	// ---------- Spam-Melder ----------
	aliasPost = $state<AliasPost[]>([]);
	gesperrt = $state<string[]>([]);

	async ladeSpam() {
		if (demoModus) return;
		const [post, sperre] = await Promise.all([
			supabase.from('alias_post').select('*').eq('passt', false).order('empfangen_am', { ascending: false }).limit(1000),
			supabase.from('alias_sperre').select('alias')
		]);
		// Tabellen fehlen noch (SQL nicht ausgefuehrt): still ignorieren
		if (!post.error) this.aliasPost = post.data as AliasPost[];
		if (!sperre.error) this.gesperrt = (sperre.data as { alias: string }[]).map((x) => x.alias);
	}

	async aliasSperren(alias: string, an: boolean) {
		this.gesperrt = an ? [...this.gesperrt, alias] : this.gesperrt.filter((a) => a !== alias);
		if (demoModus) return;
		const { data: u } = await supabase.auth.getUser();
		const r = an
			? await supabase.from('alias_sperre').insert({ user_id: u.user?.id, alias })
			: await supabase.from('alias_sperre').delete().eq('alias', alias);
		if (r.error) this.fehler = 'Sperre konnte nicht gespeichert werden: ' + r.error.message;
	}

	async trefferErledigt(id: string) {
		this.treffer = this.treffer.filter((t) => t.id !== id);
		if (!demoModus) await supabase.from('mail_treffer').update({ erledigt: true }).eq('id', id);
	}
	fehler = $state<string | null>(null);

	async laden() {
		this.laedt = true;
		this.fehler = null;
		if (demoModus) {
			this.liste = leseDemo();
			this.laedt = false;
			return;
		}
		const { data, error } = await supabase
			.from('gewinnspiele')
			.select('*')
			.order('einsendeschluss', { ascending: true, nullsFirst: false });
		if (error) this.fehler = error.message;
		else this.liste = data as Gewinnspiel[];
		this.laedt = false;
	}

	async speichern(e: Entwurf): Promise<boolean> {
		this.fehler = null;
		const sauber = bereinigen(e);
		if (demoModus) {
			if (sauber.id) {
				this.liste = this.liste.map((g) => (g.id === sauber.id ? { ...g, ...sauber } as Gewinnspiel : g));
			} else {
				this.liste = [
					{ ...sauber, id: crypto.randomUUID(), erstellt_am: new Date().toISOString() } as Gewinnspiel,
					...this.liste
				];
			}
			schreibeDemo(this.liste);
			return true;
		}
		const { id, ...felder } = sauber;
		const res = id
			? await supabase.from('gewinnspiele').update(felder).eq('id', id).select().single()
			: await supabase.from('gewinnspiele').insert(felder).select().single();
		if (res.error) {
			this.fehler = res.error.message;
			return false;
		}
		const neu = res.data as Gewinnspiel;
		this.liste = id ? this.liste.map((g) => (g.id === id ? neu : g)) : [neu, ...this.liste];
		return true;
	}

	async aendern(id: string, felder: Partial<Gewinnspiel>) {
		const alt = this.liste.find((g) => g.id === id);
		if (!alt) return;
		return this.speichern({ ...alt, ...felder });
	}

	/** Mehrere Eintraege auf einmal anlegen (Import) */
	async importieren(eintraege: Entwurf[]): Promise<boolean> {
		this.fehler = null;
		if (!eintraege.length) return true;
		const sauber = eintraege.map((e) => {
			const { id, ...rest } = bereinigen(e);
			return rest;
		});
		if (demoModus) {
			const jetzt = new Date().toISOString();
			this.liste = [
				...sauber.map((e) => ({ ...e, id: crypto.randomUUID(), erstellt_am: jetzt }) as Gewinnspiel),
				...this.liste
			];
			schreibeDemo(this.liste);
			return true;
		}
		const { data, error } = await supabase.from('gewinnspiele').insert(sauber).select();
		if (error) {
			this.fehler = error.message;
			return false;
		}
		this.liste = [...(data as Gewinnspiel[]), ...this.liste];
		return true;
	}

	async aktualisierenMehrere(liste: { id: string; felder: Partial<Gewinnspiel> }[]): Promise<boolean> {
		for (const { id, felder } of liste) {
			const ok = await this.aendern(id, felder);
			if (ok === false) return false;
		}
		return true;
	}

	async loeschen(id: string) {
		if (demoModus) {
			this.liste = this.liste.filter((g) => g.id !== id);
			schreibeDemo(this.liste);
			return;
		}
		const { error } = await supabase.from('gewinnspiele').delete().eq('id', id);
		if (error) this.fehler = error.message;
		else this.liste = this.liste.filter((g) => g.id !== id);
	}
}

const NEUE_FELDER = ['anzahl_gewinne', 'aufwand', 'gewinn_schritt', 'gewinn_antwort_bis'] as const;

function bereinigen(e: Entwurf): Entwurf {
	const leer = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
	const zahl = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
	const sauber: Entwurf = {
		...e,
		titel: e.titel.trim(),
		veranstalter: e.veranstalter.trim(),
		preis: leer(e.preis),
		link: leer(e.link),
		quelle: leer(e.quelle),
		alias: leer(e.alias),
		notiz: leer(e.notiz),
		einsendeschluss: leer(e.einsendeschluss),
		wert_eur: zahl(e.wert_eur),
		anzahl_gewinne: zahl(e.anzahl_gewinne),
		aufwand: e.aufwand || null,
		gewinn_schritt: e.gewinn_schritt || null,
		gewinn_antwort_bis: leer(e.gewinn_antwort_bis)
	};
	// Neue Felder, die es im Eintrag nie gab und die leer sind, weglassen:
	// so funktioniert Speichern auch vor der Datenbank-Migration
	for (const k of NEUE_FELDER) if (sauber[k] === null && !(k in e && e[k] !== undefined)) delete sauber[k];
	return sauber;
}

const DEMO_KEY = 'gewinn-demo-v1';
function leseDemo(): Gewinnspiel[] {
	try {
		const raw = localStorage.getItem(DEMO_KEY);
		if (raw) return JSON.parse(raw);
	} catch {
		/* Speicher nicht verfuegbar */
	}
	return demoDaten();
}
function schreibeDemo(l: Gewinnspiel[]) {
	try {
		localStorage.setItem(DEMO_KEY, JSON.stringify(l));
	} catch {
		/* ignorieren */
	}
}

export const store = new GewinnspielStore();
