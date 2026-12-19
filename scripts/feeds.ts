// Liest RSS/Atom-Feeds aus feeds.txt (z. B. Google Alerts), wertet die verlinkten Seiten aus
// und traegt passende, offene Reise-Gewinnspiele als neue Eintraege ein.
// Aufruf: node --experimental-strip-types scripts/feeds.ts [--dry-run]
import { readFileSync, appendFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { importAuswerten } from '../src/lib/import.ts';
import { seiteAuswerten, seitenText } from '../src/lib/vorschau.ts';
import type { Gewinnspiel } from '../src/lib/model.ts';
import { linkSchluessel, ohneTracking } from './postfach-regeln.ts';
import { mailSenden } from './mail-senden.ts';

const trocken = process.argv.includes('--dry-run');
const MAX_NEU = 15;

function log(z: string) {
	console.log(z);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, z + '\n');
}

// Sammelseiten und Nachrichtenportale: verlinken nur weiter, sind selbst keine Gewinnspielseite
const KEINE_VERANSTALTER =
	/(^|\.)(12gewinn|mystipendium|gewinnspielwelt|4kleeblatt|gewinnhai|supergewinne|mitspiel|giveowl|gewinnspiele-in-deutschland|gratisalarm|monsterdealz|mydealz|gewinnspielbob|kostenlos|dealdoktor|gewinnspiel-ninja|gewinnspiele-markt|adventskalender-gewinnspiele|gewinnspiel-?check|youtube|facebook|instagram|tiktok|x|twitter|reddit|pinterest|wikipedia)\.[a-z]+$/i;

const feeds = readFileSync('feeds.txt', 'utf8')
	.split('\n')
	.map((z) => z.trim())
	.filter((z) => z && !z.startsWith('#'));
if (!feeds.length) {
	log('Keine Feeds in feeds.txt eingetragen.');
	process.exit(0);
}

const entities = (s: string) =>
	s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Eintraege aus RSS oder Atom: Titel und Link */
function eintraege(xml: string): { titel: string; link: string }[] {
	const liste: { titel: string; link: string }[] = [];
	for (const m of xml.matchAll(/<(entry|item)\b[\s\S]*?<\/\1>/gi)) {
		const block = m[0];
		const titel = entities(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/<[^>]+>/g, '').trim();
		let link = block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ?? entities(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '').trim();
		link = entities(link);
		// Google-Alerts-Weiterleitung: https://www.google.com/url?...&url=ZIEL
		try {
			const u = new URL(link);
			if (/google\./.test(u.hostname) && u.searchParams.get('url')) link = u.searchParams.get('url')!;
		} catch {
			continue;
		}
		if (link) liste.push({ titel, link });
	}
	return liste;
}

async function holen(url: string): Promise<{ html: string; url: string } | null> {
	try {
		const res = await fetch(url, {
			redirect: 'follow',
			signal: AbortSignal.timeout(15000),
			headers: {
				'user-agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36',
				'accept-language': 'de-DE,de;q=0.9'
			}
		});
		if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return null;
		return { html: (await res.text()).slice(0, 1_500_000), url: res.url || url };
	} catch {
		return null;
	}
}

/** Auf einer Verzeichnisseite den Link zum Veranstalter finden */
async function veranstalterLink(url: string): Promise<string | null> {
	const seite = await holen(url);
	if (!seite) return null;
	for (const m of seite.html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
		const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
		if (!/zum gewinnspiel|jetzt teilnehmen|hier teilnehmen|zur teilnahme|mitmachen|beim veranstalter|zur aktion|teilnehmen/i.test(text)) continue;
		let ziel: URL;
		try {
			ziel = new URL(m[1].replace(/&amp;/g, '&'), seite.url);
		} catch {
			continue;
		}
		const h = ziel.hostname.replace(/^www\./, '');
		// Weiterleitungen des Verzeichnisses (/go/, /out/) sind ok, fetch folgt ihnen
		if (KEINE_VERANSTALTER.test(h) && !/\/(go|out|redirect|link|weiter)\b/i.test(ziel.pathname)) continue;
		return ziel.toString();
	}
	return null;
}

const userId = process.env.IMPORT_USER_ID ?? '';
const db = trocken ? null : createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_SECRET_KEY ?? '', { auth: { persistSession: false } });
let vorhanden: Gewinnspiel[] = [];
if (db) {
	const { data, error } = await db.from('gewinnspiele').select('*').eq('user_id', userId);
	if (error) throw error;
	vorhanden = data as Gewinnspiel[];
}
const bekannt = new Set(vorhanden.map((g) => linkSchluessel(g.link)).filter(Boolean));

const heute = new Date();
const minFrist = new Date(heute.getTime() + 2 * 86400000).toISOString().slice(0, 10);
const kandidaten: Record<string, unknown>[] = [];
const aussortiert: string[] = [];

for (const feed of feeds) {
	let xml = '';
	try {
		const res = await fetch(feed, { signal: AbortSignal.timeout(15000) });
		xml = await res.text();
	} catch (e) {
		log(`Feed nicht erreichbar: ${feed} (${(e as Error).message})`);
		continue;
	}
	const liste = eintraege(xml);
	log(`Feed: ${liste.length} Einträge (${feed.slice(0, 60)}…)`);

	for (const eintrag of liste) {
		const titel = eintrag.titel;
		let link = eintrag.link;
		if (kandidaten.length >= MAX_NEU) break;
		let host = '';
		try {
			host = new URL(link).hostname.replace(/^www\./, '');
		} catch {
			continue;
		}
		if (KEINE_VERANSTALTER.test(host)) {
			// Verzeichnis: zum Veranstalter durchklicken ("zum Gewinnspiel", "Jetzt teilnehmen")
			const ziel = await veranstalterLink(link);
			if (!ziel) {
				aussortiert.push(`${titel}: Verzeichnis ohne Veranstalter-Link (${host})`);
				continue;
			}
			link = ziel;
		}
		if (bekannt.has(linkSchluessel(ohneTracking(link)))) {
			aussortiert.push(`${titel}: schon in der App`);
			continue;
		}

		const seite = await holen(link);
		if (!seite) {
			aussortiert.push(`${titel}: Seite nicht abrufbar`);
			continue;
		}
		const ziel = ohneTracking(seite.url);
		if (KEINE_VERANSTALTER.test(new URL(ziel).hostname.replace(/^www\./, ''))) {
			aussortiert.push(`${titel}: Verzeichnis ohne Veranstalter-Link`);
			continue;
		}
		const schluessel = linkSchluessel(ziel);
		if (bekannt.has(schluessel)) {
			aussortiert.push(`${titel}: schon in der App`);
			continue;
		}
		bekannt.add(schluessel);

		const text = seitenText(seite.html).slice(0, 60000);
		// Muss eine Seite zum Mitmachen sein, kein Artikel ueber Gewinnspiele
		const mitmachen = /teilnahme|teilnehmen|mitmachen|jetzt gewinnen|gewinnspiel/iu.test(text) && /formular|absenden|abschicken|teilnahmebedingung|e-mail-adresse|ihre e-mail|deine e-mail/iu.test(text);
		const v = seiteAuswerten(seite.html, ziel, heute);
		if (!mitmachen) {
			aussortiert.push(`${titel}: keine Teilnahme-Seite`);
			continue;
		}
		if (v.kategorie !== 'reise') {
			aussortiert.push(`${titel}: kein Reisepreis erkannt`);
			continue;
		}
		if (v.einsendeschluss && v.einsendeschluss < minFrist) {
			aussortiert.push(`${titel}: abgelaufen (${v.einsendeschluss})`);
			continue;
		}
		if (/nur (?:für|in) (?:österreich|der schweiz)|wohnsitz in (?:österreich|der schweiz)/iu.test(text) && !/deutschland/iu.test(text)) {
			aussortiert.push(`${titel}: nur Österreich/Schweiz`);
			continue;
		}
		kandidaten.push({
			...v,
			titel: v.titel || titel,
			link: ziel,
			notiz: `🔔 Automatisch gefunden (Google Alert). Angaben geraten, bitte prüfen.${v.einsendeschluss ? '' : ' Frist unbekannt.'}${v.notiz ? ' ' + v.notiz : ''}`
		});
	}
}

const ergebnis = importAuswerten(JSON.stringify(kandidaten), vorhanden);
log(`${ergebnis.neu.length} neu, ${ergebnis.doppelt.length} schon vorhanden, ${aussortiert.length} aussortiert, ${ergebnis.fehler.length} Fehler`);
ergebnis.neu.forEach((e) => log(`- 🔔 ${e.titel} (${e.veranstalter})${e.einsendeschluss ? ' bis ' + e.einsendeschluss : ''}: ${e.link}`));
aussortiert.forEach((a) => log(`- ⏭️ ${a}`));
ergebnis.fehler.forEach((f) => log('- Fehler: ' + f));

if (db && ergebnis.neu.length) {
	const { error } = await db.from('gewinnspiele').insert(ergebnis.neu.map((e) => ({ ...e, user_id: userId })));
	if (error) {
		log('Fehler beim Eintragen: ' + error.message);
		process.exit(1);
	}
	try {
		await mailSenden(
			`🔔 ${ergebnis.neu.length} neue Reise-Gewinnspiele aus Google Alerts`,
			[
				'Automatisch gefunden und in die App eingetragen. Preis und Frist sind aus der Seite geraten, bitte kurz prüfen:',
				...ergebnis.neu.map((e) => `🔔 ${e.titel}${e.einsendeschluss ? ', bis ' + e.einsendeschluss.split('-').reverse().join('.') : ''}: ${e.link}`)
			],
			'/'
		);
	} catch (err) {
		log('E-Mail fehlgeschlagen: ' + (err as Error).message);
	}
}
