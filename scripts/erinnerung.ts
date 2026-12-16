// Taegliche Erinnerung per Web Push. Laeuft als GitHub Action (siehe .github/workflows/erinnerung.yml).
// Umgebung: SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PRIVATE_KEY, optional --test (sendet immer)
import { appendFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { VAPID_PUBLIC_KEY } from '../src/lib/push-key.ts';
import { mailSenden } from './mail-senden.ts';
import type { Gewinnspiel } from '../src/lib/model.ts';
import { gewinnAntwortOffen, heuteFaellig, istAbgelaufen, tageBis } from '../src/lib/model.ts';

const test = process.argv.includes('--test');
const log = (z: string) => {
	console.log(z);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, z + '\n');
};

const { SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PRIVATE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
	log('Fehler: SUPABASE_URL oder SUPABASE_SECRET_KEY fehlt (GitHub Secrets prüfen).');
	process.exit(1);
}

if (VAPID_PRIVATE_KEY) webpush.setVapidDetails('mailto:gewinn@geschmuckelt.de', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const { data: abos, error } = await db.from('push_abos').select('*');
if (error) log('Hinweis: Push-Abos nicht lesbar: ' + error.message);
log(`Push: ${abos?.length ?? 0} Gerät(e) angemeldet, Schlüssel ${VAPID_PRIVATE_KEY ? 'vorhanden' : 'FEHLT (Secret VAPID_PRIVATE_KEY)'}.`);

type Abo = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
const nachUser = new Map<string, Abo[]>();
(abos ?? []).forEach((a: Abo) => nachUser.set(a.user_id, [...(nachUser.get(a.user_id) ?? []), a]));
// E-Mail-Erinnerung auch ohne Push-Geraet
if (process.env.IMPORT_USER_ID && !nachUser.has(process.env.IMPORT_USER_ID)) nachUser.set(process.env.IMPORT_USER_ID, []);
if (!nachUser.size) {
	log('Weder Push-Geräte noch IMPORT_USER_ID für E-Mail vorhanden.');
	process.exit(0);
}

for (const [userId, geraete] of nachUser) {
	const { data, error: e2 } = await db.from('gewinnspiele').select('*').eq('user_id', userId);
	if (e2) {
		log('Fehler beim Laden der Gewinnspiele: ' + e2.message);
		continue;
	}
	const liste = data as Gewinnspiel[];

	// Aufraeumen: 6 Wochen nach Fristende ohne Gewinnnachricht gilt ein Gewinnspiel als nicht gewonnen
	const verfallen = liste.filter((g) => g.status === 'teilgenommen' && (tageBis(g.einsendeschluss) ?? 0) < -42);
	for (const g of verfallen) {
		const { error: e4 } = await db.from('gewinnspiele').update({ status: 'verloren' }).eq('id', g.id);
		if (!e4) g.status = 'verloren';
	}
	if (verfallen.length) log(`${verfallen.length} Gewinnspiel(e) nach 6 Wochen ohne Nachricht auf „Nicht gewonnen“ gesetzt.`);
	// Monatliche nur am Monatsanfang (1. bis 3.) und in den letzten 5 Tagen erwähnen, sonst nervt es täglich
	const tag = new Date().getDate();
	const monatsende = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
	const monatsZeit = tag <= 3 || tag > monatsende - 5;
	const faellig = liste.filter((g) => heuteFaellig(g) && (g.rhythmus !== 'monatlich' || monatsZeit));
	const endenBald = liste.filter((g) => {
		if (g.status !== 'neu' || istAbgelaufen(g)) return false;
		const t = tageBis(g.einsendeschluss);
		return t !== null && t <= 1;
	});

	const gewinnFristen = liste.filter((g) => {
		if (!gewinnAntwortOffen(g)) return false;
		const t = tageBis(g.gewinn_antwort_bis ?? null);
		return t === null || t <= 2; // ohne Frist: trotzdem erinnern, bis abgehakt
	});

	const { data: offeneBest } = await db
		.from('mail_treffer')
		.select('betreff, gewinnspiel_id, link')
		.eq('user_id', userId)
		.eq('art', 'bestaetigung')
		.eq('erledigt', false);
	const bestaetigen = (offeneBest ?? []).map((b: { betreff: string | null; gewinnspiel_id: string | null; link: string | null }) => ({
		titel: liste.find((g) => g.id === b.gewinnspiel_id)?.titel ?? b.betreff ?? 'Gewinnspiel',
		link: b.link
	}));

	if (!faellig.length && !endenBald.length && !gewinnFristen.length && !bestaetigen.length && !test) {
		log('Heute nichts zu erinnern.');
		continue;
	}

	const teile: string[] = [];
	if (bestaetigen.length) teile.push(`📩 ${bestaetigen.length} bestätigen`);
	if (gewinnFristen.length) teile.push(`🏆 ${gewinnFristen.length} Gewinn${gewinnFristen.length === 1 ? '' : 'e'} bestätigen`);
	if (faellig.length) teile.push(`${faellig.length} heute fällig`);
	if (endenBald.length) teile.push(`${endenBald.length} ${endenBald.length === 1 ? 'endet' : 'enden'} bald`);
	const namen = [...gewinnFristen, ...endenBald, ...faellig].slice(0, 3).map((g) => g.titel);
	const nachricht = {
		titel: teile.length ? 'Gewinnspiele: ' + teile.join(', ') : 'Gewinnspiele: Test',
		text: namen.length ? namen.join(' · ') : 'Erinnerungen funktionieren.',
		url: gewinnFristen.length ? '/?ansicht=gewonnen' : faellig.length ? '/?ansicht=faellig' : '/'
	};

	try {
		const ergebnis = await mailSenden(
			nachricht.titel,
			[
				...gewinnFristen.map((g) => `🏆 Gewinn bestätigen: ${g.titel}`),
				...bestaetigen.map((b) => `📩 Teilnahme bestätigen: ${b.titel}${b.link ? ' ' + b.link : ''}`),
				...endenBald.map((g) => `⏰ Endet bald: ${g.titel}`),
				...faellig.map((g) => `🔁 ${g.rhythmus === 'monatlich' ? 'Diesen Monat wieder mitmachen' : 'Heute fällig'}: ${g.titel}`),
				...(test && !teile.length ? ['Test: E-Mail-Erinnerungen funktionieren.'] : [])
			],
			nachricht.url
		);
		if (ergebnis) log('Gesendet: ' + ergebnis);
	} catch (err) {
		log('E-Mail fehlgeschlagen: ' + String((err as Error).message));
	}

	for (const g of VAPID_PRIVATE_KEY ? geraete : []) {
		try {
			await webpush.sendNotification(
				{ endpoint: g.endpoint, keys: { p256dh: g.p256dh, auth: g.auth } },
				JSON.stringify(nachricht),
				{ TTL: 60 * 60 * 12 }
			);
			log(`Gesendet: ${nachricht.titel}`);
		} catch (err) {
			const code = (err as { statusCode?: number }).statusCode;
			if (code === 404 || code === 410) {
				await db.from('push_abos').delete().eq('id', g.id);
				log('Abgelaufenes Gerät entfernt.');
			} else {
				log('Senden fehlgeschlagen: ' + String((err as Error).message));
			}
		}
	}
}
