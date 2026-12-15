// Taegliche Erinnerung per Web Push. Laeuft als GitHub Action (siehe .github/workflows/erinnerung.yml).
// Umgebung: SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PRIVATE_KEY, optional --test (sendet immer)
import { appendFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { VAPID_PUBLIC_KEY } from '../src/lib/push-key.ts';
import type { Gewinnspiel } from '../src/lib/model.ts';
import { gewinnAntwortOffen, heuteFaellig, istAbgelaufen, tageBis } from '../src/lib/model.ts';

const test = process.argv.includes('--test');
const log = (z: string) => {
	console.log(z);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, z + '\n');
};

const { SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PRIVATE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !VAPID_PRIVATE_KEY) {
	log('Fehler: SUPABASE_URL, SUPABASE_SECRET_KEY oder VAPID_PRIVATE_KEY fehlt (GitHub Secrets prüfen).');
	process.exit(1);
}

webpush.setVapidDetails('mailto:gewinn@geschmuckelt.de', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const { data: abos, error } = await db.from('push_abos').select('*');
if (error) {
	log('Fehler beim Laden der Abos: ' + error.message);
	process.exit(1);
}
if (!abos?.length) {
	log('Keine Geräte für Erinnerungen angemeldet.');
	process.exit(0);
}

const nachUser = new Map<string, typeof abos>();
abos.forEach((a) => nachUser.set(a.user_id, [...(nachUser.get(a.user_id) ?? []), a]));

for (const [userId, geraete] of nachUser) {
	const { data, error: e2 } = await db.from('gewinnspiele').select('*').eq('user_id', userId);
	if (e2) {
		log('Fehler beim Laden der Gewinnspiele: ' + e2.message);
		continue;
	}
	const liste = data as Gewinnspiel[];
	const faellig = liste.filter(heuteFaellig);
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

	if (!faellig.length && !endenBald.length && !gewinnFristen.length && !test) {
		log('Heute nichts zu erinnern.');
		continue;
	}

	const teile: string[] = [];
	if (gewinnFristen.length) teile.push(`🏆 ${gewinnFristen.length} Gewinn${gewinnFristen.length === 1 ? '' : 'e'} bestätigen`);
	if (faellig.length) teile.push(`${faellig.length} heute fällig`);
	if (endenBald.length) teile.push(`${endenBald.length} ${endenBald.length === 1 ? 'endet' : 'enden'} bald`);
	const namen = [...gewinnFristen, ...endenBald, ...faellig].slice(0, 3).map((g) => g.titel);
	const nachricht = {
		titel: teile.length ? 'Gewinnspiele: ' + teile.join(', ') : 'Gewinnspiele: Test',
		text: namen.length ? namen.join(' · ') : 'Erinnerungen funktionieren.',
		url: gewinnFristen.length ? '/?ansicht=gewonnen' : faellig.length ? '/?ansicht=faellig' : '/'
	};

	for (const g of geraete) {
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
