import { supabase, supabaseConfigured } from './supabase.ts';
import type { Entwurf, Gewinnspiel } from './model.ts';
import { demoDaten } from './demo.ts';

/** Ohne Supabase-Zugangsdaten laeuft die App im Demo-Modus mit Beispieldaten im Browser. */
export const demoModus = !supabaseConfigured;

class GewinnspielStore {
	liste = $state<Gewinnspiel[]>([]);
	laedt = $state(false);
	/** Zuletzt ueber "Teilnehmen" geoeffnetes Gewinnspiel, fuer die Rueckfrage beim Zurueckkommen */
	geoeffnet = $state<string | null>(null);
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

function bereinigen(e: Entwurf): Entwurf {
	const leer = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
	return {
		...e,
		titel: e.titel.trim(),
		veranstalter: e.veranstalter.trim(),
		preis: leer(e.preis),
		link: leer(e.link),
		quelle: leer(e.quelle),
		alias: leer(e.alias),
		notiz: leer(e.notiz),
		einsendeschluss: leer(e.einsendeschluss),
		wert_eur: e.wert_eur === null || (e.wert_eur as unknown) === '' ? null : Number(e.wert_eur)
	};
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
