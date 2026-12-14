// Traegt Gewinnspiel-Listen aus imports/*.json in Supabase ein.
// Aufruf: node --experimental-strip-types scripts/import.ts [--dry-run] imports/2026-12-21.json
// Umgebung: SUPABASE_URL, SUPABASE_SECRET_KEY, IMPORT_USER_ID
import { readFileSync, appendFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { importAuswerten } from '../src/lib/import.ts';
import type { Gewinnspiel } from '../src/lib/model.ts';

const args = process.argv.slice(2);
const trocken = args.includes('--dry-run');
const dateien = args.filter((a) => !a.startsWith('--'));

function bericht(zeile: string) {
	console.log(zeile);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, zeile + '\n');
}

if (!dateien.length) {
	bericht('Keine Import-Dateien übergeben.');
	process.exit(0);
}

const userId = process.env.IMPORT_USER_ID ?? '';
const db = trocken
	? null
	: createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_SECRET_KEY ?? '', {
			auth: { persistSession: false }
		});

if (!trocken && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY || !userId)) {
	bericht('Fehler: SUPABASE_URL, SUPABASE_SECRET_KEY oder IMPORT_USER_ID fehlt (GitHub Secrets prüfen).');
	process.exit(1);
}

let vorhanden: Gewinnspiel[] = [];
if (db) {
	const { data, error } = await db.from('gewinnspiele').select('*').eq('user_id', userId);
	if (error) {
		bericht('Fehler beim Laden: ' + error.message);
		process.exit(1);
	}
	vorhanden = data as Gewinnspiel[];
}

let fehlgeschlagen = false;
for (const datei of dateien) {
	const ergebnis = importAuswerten(readFileSync(datei, 'utf8'), vorhanden);
	bericht(`### ${datei}`);
	bericht(`${ergebnis.neu.length} neu, ${ergebnis.aktualisieren.length} aktualisiert, ${ergebnis.doppelt.length} übersprungen, ${ergebnis.fehler.length} Fehler`);
	ergebnis.fehler.forEach((f) => bericht('- ' + f));
	ergebnis.neu.forEach((e) => bericht(`- neu: ${e.titel} (${e.veranstalter})`));

	if (!db) continue;

	if (ergebnis.neu.length) {
		const zeilen = ergebnis.neu.map((e) => ({ ...e, user_id: userId }));
		const { data, error } = await db.from('gewinnspiele').insert(zeilen).select();
		if (error) {
			bericht('Fehler beim Eintragen: ' + error.message);
			fehlgeschlagen = true;
		} else {
			vorhanden = [...vorhanden, ...(data as Gewinnspiel[])];
		}
	}
	for (const a of ergebnis.aktualisieren) {
		const { error } = await db.from('gewinnspiele').update(a.felder).eq('id', a.id).eq('user_id', userId);
		if (error) {
			bericht(`Fehler beim Aktualisieren von ${a.titel}: ${error.message}`);
			fehlgeschlagen = true;
		}
	}
}

process.exit(fehlgeschlagen ? 1 : 0);
