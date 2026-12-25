// Prueft das Gewinnspiel-Postfach per IMAP auf moegliche Gewinnbenachrichtigungen.
// Laeuft als GitHub Action (siehe .github/workflows/postfach.yml).
// Umgebung: SUPABASE_URL, SUPABASE_SECRET_KEY, IMPORT_USER_ID, IMAP_PASSWORT,
//           optional IMAP_USER (Standard gewinn@geschmuckelt.de), IMAP_HOST (Standard imap.goneo.de),
//           VAPID_PRIVATE_KEY (fuer Push), TAGE (wie weit zurueck, Standard 3)
import { appendFileSync } from 'node:fs';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { VAPID_PUBLIC_KEY } from '../src/lib/push-key.ts';
import type { Gewinnspiel } from '../src/lib/model.ts';
import { abmeldeLinkImText, abmeldung, absenderPasst, domainKern, bestaetigungPruefen, bewerten, gewinnspielHinweise, linkSchluessel, REISE_BEZUG, KEIN_HINWEIS, ohneTracking } from './postfach-regeln.ts';
import { mailSenden } from './mail-senden.ts';

const log = (z: string) => {
	console.log(z);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, z + '\n');
};

const env = process.env;
const imapUser = env.IMAP_USER || 'gewinn@geschmuckelt.de';
const aliasDomain = imapUser.split('@')[1];
if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !env.IMPORT_USER_ID || !env.IMAP_PASSWORT) {
	log('Fehler: SUPABASE_URL, SUPABASE_SECRET_KEY, IMPORT_USER_ID oder IMAP_PASSWORT fehlt (GitHub Secrets prüfen).');
	process.exit(1);
}
const userId = env.IMPORT_USER_ID;
// Einmal-Modus: gefundene Treffer gleich als erledigt speichern und nichts verschicken
const alsErledigt = env.ALS_ERLEDIGT === 'true';
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const { data: liste, error } = await db.from('gewinnspiele').select('*').eq('user_id', userId);
if (error) {
	log('Fehler beim Laden der Gewinnspiele: ' + error.message);
	process.exit(1);
}

// Verbinden mit Wiederholung: kurze Netz- oder DNS-Aussetzer (z. B. EAI_AGAIN) sollen keinen Fehlalarm ausloesen
function neuerClient() {
	return new ImapFlow({
		host: env.IMAP_HOST || 'imap.goneo.de',
		port: 993,
		secure: true,
		auth: { user: imapUser, pass: env.IMAP_PASSWORT },
		logger: false
	});
}
let client = neuerClient();
for (let versuch = 1; ; versuch++) {
	try {
		await client.connect();
		break;
	} catch (e) {
		const err = e as Error & { code?: string; authenticationFailed?: boolean };
		// Falsches Passwort nicht wiederholen, das wird nicht besser
		if (err.authenticationFailed || versuch >= 4) throw e;
		log(`Verbindung fehlgeschlagen (${err.code ?? err.message}), neuer Versuch in ${versuch * 30} Sekunden …`);
		await new Promise((r) => setTimeout(r, versuch * 30000));
		client = neuerClient();
	}
}

const seit = new Date(Date.now() - Number(env.TAGE || 3) * 86400000);
const ordner = (await client.list()).map((m) => m.path).filter((p) => /^(inbox|spam|junk)$/i.test(p.split(/[./]/).pop() ?? ''));
const neueTreffer: { betreff: string; titel: string | null; verdacht: string | null }[] = [];
const neueBestaetigungen: { betreff: string; titel: string | null; link: string | null }[] = [];
const bestaetigungIgnoriert: string[] = [];
const fremdeAbsender: string[] = [];
const absagen: string[] = [];
const nurWerbung: string[] = [];
let newsletterNeu = 0;
const neueHinweise: { titel: string; von: string; link: string; frist: string | null }[] = [];
const andereHinweise: string[] = [];
// Absender, von denen schon Reise-Gewinnspiele in der Liste stehen (z. B. merian.de, bergwelten.com)
const reiseDomains = new Set(
	(liste ?? [])
		.filter((g: Gewinnspiel) => g.kategorie === 'reise')
		.flatMap((g: Gewinnspiel) => [g.link, g.quelle ? 'https://' + g.quelle : null])
		.map((u: string | null) => { try { return u ? hauptdomain('x@' + new URL(u.startsWith('http') ? u : 'https://' + u).hostname) : ''; } catch { return ''; } })
		.filter(Boolean)
);
const bekannteLinks = new Set((liste ?? []).map((g: Gewinnspiel) => linkSchluessel(g.link)).filter(Boolean));

/** Tracking-Links aus Newslettern aufloesen, damit die echte Gewinnspielseite gespeichert wird */
async function zielAdresse(url: string): Promise<string> {
	try {
		const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'Mozilla/5.0 (Gewinnspiel-Merkliste)' } });
		await res.body?.cancel();
		return res.url || url;
	} catch {
		return url;
	}
}

/** Gewinnspiel-Hinweise aus einem Newsletter als neue Eintraege anlegen (nur Reise, ohne Dubletten) */
async function hinweiseAuswerten(
	html: string,
	text: string,
	von: { address?: string; name?: string } | undefined,
	betreff: string,
	datum: Date | undefined
) {
	for (const h of gewinnspielHinweise(html, text)) {
		const ziel = ohneTracking(await zielAdresse(h.url));
		if (KEIN_HINWEIS.test(ziel)) continue;
		const schluessel = linkSchluessel(ziel);
		if (!schluessel || bekannteLinks.has(schluessel)) continue;
		bekannteLinks.add(schluessel);
		const absender = von?.name?.trim() || hauptdomain(von?.address ?? '') || 'Newsletter';
		const reise = h.reise || REISE_BEZUG.test(betreff) || reiseDomains.has(hauptdomain(von?.address ?? ''));
		if (!reise) {
			andereHinweise.push(`${h.linkText || betreff} (${absender}): ${ziel}`);
			continue;
		}
		if (h.einsendeschluss && h.einsendeschluss < new Date().toISOString().slice(0, 10)) continue;
		const generisch = /^(?:jetzt |hier )?(?:teilnehmen|mitmachen|mitspielen|zum gewinnspiel|mehr|hier|klicken|gewinnen)\b/iu.test(h.linkText);
		const titel = (h.linkText.length >= 12 && !generisch ? h.linkText : betreff || 'Gewinnspiel aus Newsletter').slice(0, 120);
		let host = '';
		try { host = new URL(ziel).hostname.replace(/^www\./, ''); } catch { /* egal */ }
		const tag = (datum ?? new Date()).toLocaleDateString('de-DE');
		const { error: e } = await db.from('gewinnspiele').insert({
			user_id: userId,
			titel,
			veranstalter: absender.slice(0, 80),
			preis: null,
			kategorie: 'reise',
			art: 'formular',
			rhythmus: 'einmalig',
			link: ziel,
			quelle: host || null,
			einsendeschluss: h.einsendeschluss,
			notiz: `📰 Hinweis aus dem Newsletter von ${absender} (${tag}, „${betreff.slice(0, 80)}“). Preis, Frist und Bedingungen bitte auf der Seite prüfen.`
		});
		if (e) log('Fehler beim Anlegen eines Hinweises: ' + e.message);
		else neueHinweise.push({ titel, von: absender, link: ziel, frist: h.einsendeschluss });
	}
}

/** "news.trendtours.com" -> "trendtours.com" (grob, reicht fuer Absender-Gruppierung) */
function hauptdomain(adresse: string): string {
	const d = (adresse.split('@')[1] ?? '').toLowerCase();
	const teile = d.split('.');
	const zweistufig = /^(co|com|org|net)\.[a-z]{2}$/.test(teile.slice(-2).join('.'));
	return teile.slice(zweistufig ? -3 : -2).join('.');
}

async function newsletterMerken(
	von: { address?: string; name?: string } | undefined,
	header: unknown,
	alias: string | null,
	gewinnspielId: string | null,
	datum: Date | undefined,
	ersatzLink: string | null = null
) {
	const kopf = abmeldung(header as string);
	const link = kopf.link ?? ersatzLink;
	const mail = kopf.mail;
	if (!link && !mail) return;
	const domain = hauptdomain(von?.address ?? '');
	if (!domain) return;
	const { data: alt } = await db.from('newsletter').select('*').eq('user_id', userId).eq('domain', domain).maybeSingle();
	const zeit = datum?.toISOString() ?? new Date().toISOString();
	if (!alt) {
		const { error: e } = await db.from('newsletter').insert({
			user_id: userId, domain, absender: von?.address ?? null, name: von?.name ?? null, alias,
			gewinnspiel_id: gewinnspielId, abmelde_link: link, abmelde_mail: mail, letzte_mail: zeit
		});
		if (!e) newsletterNeu++;
		return;
	}
	// Nur neuere Mails zaehlen (die Pruefung schaut mehrere Tage zurueck)
	if (alt.letzte_mail && new Date(alt.letzte_mail) >= new Date(zeit)) return;
	await db
		.from('newsletter')
		.update({
			anzahl: (alt.anzahl ?? 0) + 1,
			letzte_mail: zeit,
			abmelde_link: link ?? alt.abmelde_link,
			abmelde_mail: mail ?? alt.abmelde_mail,
			gewinnspiel_id: alt.gewinnspiel_id ?? gewinnspielId,
			alias: alt.alias ?? alias
		})
		.eq('id', alt.id);
}
// Aufraeumen: frueher irrtuemlich angelegte Newsletter-Hinweise (z. B. Einstellungs-Seiten) entfernen
for (const g of (liste ?? []) as Gewinnspiel[]) {
	if (g.notiz?.startsWith('📰') && g.status === 'neu' && g.link && KEIN_HINWEIS.test(g.link)) {
		const { error: e } = await db.from('gewinnspiele').update({ status: 'ignoriert' }).eq('id', g.id).eq('user_id', userId);
		log(e ? 'Fehler beim Aufräumen: ' + e.message : `- 🧹 Fehlerhaften Hinweis ausgeblendet: ${g.titel}`);
	}
}

let geprueft = 0;

// Spam-Melder: gesperrte Aliasse (Mails dorthin wandern in den Ordner "Gesperrt")
const { data: sperrDaten, error: sperrFehler } = await db.from('alias_sperre').select('alias').eq('user_id', userId);
if (sperrFehler) log('Hinweis: Spam-Melder noch nicht eingerichtet (supabase/007-spam-melder.sql ausführen). ' + sperrFehler.message);
const spamAktiv = !sperrFehler;
const gesperrt = new Set((sperrDaten ?? []).map((x: { alias: string }) => x.alias.toLowerCase()));
const SPERR_ORDNER = 'Gesperrt';

// Voller Mailtext fuer den Knopf "Mail anzeigen", sobald die Spalte existiert
const { error: textFehler } = await db.from('mail_treffer').select('text').limit(1);
if (textFehler) log('Hinweis: „Mail anzeigen“ noch nicht eingerichtet (supabase/010-mail-text.sql ausführen). ' + textFehler.message);
const mailText = (t: string) => t.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000) || null;
let aliasPostNeu = 0;
let aliasPostFremd = 0;
let verschoben = 0;

for (const pfad of ordner) {
	const lock = await client.getMailboxLock(pfad);
	const wegschieben: number[] = [];
	try {
		const uids = (await client.search({ since: seit }, { uid: true })) || [];
		for await (const msg of client.fetch(uids, { source: true, envelope: true }, { uid: true })) {
			geprueft++;
			const mail = await simpleParser(msg.source as Buffer);
			const adressen = (feld: unknown) =>
				(Array.isArray(feld) ? feld : feld ? [feld] : []).flatMap((a: { value?: { address?: string }[] }) =>
					(a.value ?? []).map((v) => (v.address ?? '').toLowerCase())
				);
			const empfaenger = [...adressen(mail.to), ...adressen(mail.cc), ...adressen(mail.headers.get('delivered-to') ? { value: [{ address: String(mail.headers.get('delivered-to')) }] } : null)].filter(Boolean);
			const von = mail.from?.value?.[0];
			// Eigene Erinnerungs-Mails nicht auswerten
			if ((von?.address ?? '').toLowerCase() === imapUser.toLowerCase()) continue;
			const abmeldeImText = abmeldeLinkImText(typeof mail.html === 'string' ? mail.html : '', mail.text ?? '');
			const b = bewerten(
				{
					empfaenger,
					absender: (von?.address ?? '').toLowerCase(),
					absenderName: von?.name ?? '',
					betreff: mail.subject ?? '',
					text: mail.text ?? String(mail.html || '').replace(/<[^>]+>/g, ' '),
					html: typeof mail.html === 'string' ? mail.html : '',
					newsletter: !!(mail.headers.get('list-unsubscribe') || abmeldeImText),
					datum: mail.date
				},
				liste as Gewinnspiel[],
				aliasDomain
			);
			// Spam-Melder: jede Mail an einen Gewinnspiel-Alias merken, mit "passt zum Veranstalter?"
			if (spamAktiv && b.alias && b.aliasGewinnspiel && b.alias !== imapUser.toLowerCase()) {
				const mailLinks = [...String(mail.html || mail.text || '').matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0]).slice(0, 300);
				const passt = absenderPasst(b.aliasGewinnspiel, (von?.address ?? '').toLowerCase(), von?.name ?? '', b.bestaetigungsLink, mailLinks);
				const { data: ap, error: eAp } = await db
					.from('alias_post')
					.upsert(
						{
							user_id: userId,
							message_id: mail.messageId ?? `${pfad}:${msg.uid}`,
							alias: b.alias,
							gewinnspiel_id: b.aliasGewinnspiel.id,
							absender: von?.address ?? null,
							absender_name: von?.name ?? null,
							domain: domainKern((von?.address ?? '').split('@')[1] ?? '') || null,
							betreff: (mail.subject ?? '').slice(0, 200),
							empfangen_am: mail.date?.toISOString() ?? null,
							passt
						},
						{ onConflict: 'user_id,message_id' }
					)
					.select('id, erstellt_am');
				if (eAp) log('Fehler beim Spam-Melder: ' + eAp.message);
				else if (ap?.length && Date.now() - new Date(ap[0].erstellt_am).getTime() < 600000) {
					aliasPostNeu++;
					if (!passt) aliasPostFremd++;
				}
			}
			if (b.alias && gesperrt.has(b.alias)) {
				wegschieben.push(msg.uid);
				continue;
			}

			// Bestaetigungs-Mails sind noch kein Newsletter, ihr Abmeldelink waere verfrueht
			const ersatz = b.bestaetigung ? null : abmeldeImText;
			await newsletterMerken(von, mail.headers.get('list-unsubscribe'), b.alias, b.gewinnspiel?.id ?? null, mail.date, ersatz);

			// Newsletter (keine Gewinn-, Bestaetigungs- oder Absage-Mail): nach Gewinnspiel-Hinweisen suchen
			const istNewsletter = !!(mail.headers.get('list-unsubscribe') || ersatz);
			if (istNewsletter && !b.gewinn && !b.bestaetigung && !b.absage) {
				await hinweiseAuswerten(typeof mail.html === 'string' ? mail.html : '', mail.text ?? '', von, mail.subject ?? '', mail.date);
			}

			if (b.absage && b.gewinnspiel && ['neu', 'teilgenommen'].includes(b.gewinnspiel.status)) {
				const { error: e3 } = await db
					.from('gewinnspiele')
					.update({ status: 'verloren' })
					.eq('id', b.gewinnspiel.id)
					.eq('user_id', userId);
				if (!e3) {
					absagen.push(b.gewinnspiel.titel);
					b.gewinnspiel.status = 'verloren';
				}
			}

			if (b.nurWerbung) nurWerbung.push(`${mail.subject ?? ''} (${b.gewinnspiel?.titel})`);
			if (!b.gewinn && !b.bestaetigung) continue;

			// Bestaetigungen nur fuer eigene Teilnahmen, fremde Absender als Warnung
			let fremd: string | null = null;
			if (b.bestaetigung) {
				const p = bestaetigungPruefen(b, (von?.address ?? '').toLowerCase(), von?.name ?? '');
				if (p.ergebnis === 'ignorieren') {
					bestaetigungIgnoriert.push(`${mail.subject ?? ''} (${p.grund})`);
					continue;
				}
				b.gewinnspiel = p.gewinnspiel;
				// Link bei fremden Absendern behalten: die App bietet "Trotzdem bestaetigen" an
				if (p.ergebnis === 'fremd') fremd = p.grund;
			}

			const messageId = mail.messageId ?? `${pfad}:${msg.uid}`;
			const { data: neu, error: e2 } = await db
				.from('mail_treffer')
				.upsert(
					{
						user_id: userId,
						gewinnspiel_id: b.gewinnspiel?.id ?? null,
						message_id: messageId,
						empfaenger: b.alias ?? empfaenger[0] ?? null,
						absender: von?.address ?? null,
						betreff: mail.subject ?? null,
						auszug: (mail.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
						empfangen_am: mail.date?.toISOString() ?? null,
						verdacht: b.gewinn ? b.verdacht : fremd,
						erledigt: alsErledigt,
						...(textFehler ? {} : { text: mailText(mail.text ?? '') }),
						...(b.bestaetigung ? { art: 'bestaetigung', link: b.bestaetigungsLink } : {})
					},
					{ onConflict: 'user_id,message_id', ignoreDuplicates: true }
				)
				.select();
			if (e2) log('Fehler beim Speichern: ' + e2.message);
			// Aeltere Warnungen ohne Link nachtragen (frueher wurde der Link bei fremden Absendern verworfen)
			if (!e2 && !neu?.length && fremd && b.bestaetigungsLink) {
				const { error: eLink } = await db
					.from('mail_treffer')
					.update({ link: b.bestaetigungsLink })
					.eq('user_id', userId)
					.eq('message_id', messageId)
					.is('link', null);
				if (eLink) log('Link nachtragen fehlgeschlagen (supabase/009 ausführen?): ' + eLink.message);
			}
			// Karten von frueher, die noch offen sind: Mailtext nachtragen
			if (!e2 && !neu?.length && !textFehler) {
				const { error: eText } = await db
					.from('mail_treffer')
					.update({ text: mailText(mail.text ?? '') })
					.eq('user_id', userId)
					.eq('message_id', messageId)
					.eq('erledigt', false)
					.is('text', null);
				if (eText) log('Mailtext nachtragen fehlgeschlagen: ' + eText.message);
			}
			if (e2) continue;
			if (neu?.length && fremd) fremdeAbsender.push(`${mail.subject ?? ''} von ${von?.address ?? '?'} an ${b.alias}`);
			else if (neu?.length && b.bestaetigung)
				neueBestaetigungen.push({ betreff: mail.subject ?? '', titel: b.gewinnspiel?.titel ?? null, link: b.bestaetigungsLink });
			else if (neu?.length) neueTreffer.push({ betreff: mail.subject ?? '', titel: b.gewinnspiel?.titel ?? null, verdacht: b.verdacht });
		}
		if (wegschieben.length && pfad.toLowerCase() !== SPERR_ORDNER.toLowerCase()) {
			if (!(await client.list()).some((m) => m.path === SPERR_ORDNER)) await client.mailboxCreate(SPERR_ORDNER).catch(() => {});
			const r = await client.messageMove(wegschieben, SPERR_ORDNER, { uid: true }).catch((e: Error) => {
				log('Verschieben fehlgeschlagen: ' + e.message);
				return null;
			});
			if (r) verschoben += wegschieben.length;
		}
	} finally {
		lock.release();
	}
}
await client.logout();
if (spamAktiv) log(`Spam-Melder: ${aliasPostNeu} neue Mails an Aliasse erfasst, davon ${aliasPostFremd} von fremden Absendern. ${verschoben} Mails an gesperrte Aliasse nach „${SPERR_ORDNER}“ verschoben.`);

log(`${geprueft} Mails geprüft (${ordner.join(', ')}), ${neueTreffer.length} neue mögliche Gewinnbenachrichtigungen.`);
log(`${neueBestaetigungen.length} neue Bestätigungs-Mails, ${newsletterNeu} neue Newsletter-Absender.`);
log(`${neueHinweise.length} neue Gewinnspiel-Hinweise aus Newslettern (Reise), ${andereHinweise.length} andere übersprungen.`);
neueHinweise.forEach((h) => log(`- 📰 ${h.titel} (${h.von})${h.frist ? ' bis ' + h.frist : ''}: ${h.link}`));
andereHinweise.forEach((t) => log(`- ⏭️ kein Reise-Bezug: ${t}`));
nurWerbung.forEach((t) => log(`- ⏭️ Werbung für laufendes Gewinnspiel, kein Gewinn: ${t}`));
absagen.forEach((t) => log(`- ❌ Absage erkannt, auf „Nicht gewonnen“ gesetzt: ${t}`));
fremdeAbsender.forEach((t) => log(`- ⚠️ Fremder Absender an Alias: ${t}`));
bestaetigungIgnoriert.forEach((t) => log(`- ⏭️ Bestätigung übersprungen: ${t}`));
neueBestaetigungen.forEach((t) => log(`- 📩 ${t.betreff}${t.titel ? ` (${t.titel})` : ''}${t.link ? '' : ' (kein Link gefunden)'}`));
neueTreffer.forEach((t) => log(`- ${t.verdacht ? '⚠️ ' : '🏆 '}${t.betreff}${t.titel ? ` (${t.titel})` : ''}${t.verdacht ? `: ${t.verdacht}` : ''}`));

if (alsErledigt) {
	log('Einmal-Modus: alles als erledigt gespeichert, keine Benachrichtigungen verschickt.');
	process.exit(0);
}

// E-Mail, falls eingerichtet
if (neueTreffer.length) {
	try {
		const ergebnis = await mailSenden(
			neueTreffer.some((t) => !t.verdacht) ? '🏆 Mögliche Gewinnbenachrichtigung' : '⚠️ Verdächtige Gewinn-Mail',
			neueTreffer.map((t) => `${t.verdacht ? '⚠️' : '🏆'} ${t.betreff}${t.titel ? ` (${t.titel})` : ''}${t.verdacht ? `: ${t.verdacht}` : ''}`),
			'/?ansicht=gewonnen'
		);
		if (ergebnis) log('Gesendet: ' + ergebnis);
	} catch (err) {
		log('E-Mail fehlgeschlagen: ' + String((err as Error).message));
	}
}

if (neueBestaetigungen.length) {
	try {
		const ergebnis = await mailSenden(
			`📩 ${neueBestaetigungen.length} Teilnahme${neueBestaetigungen.length > 1 ? 'n' : ''} bestätigen`,
			[
				'Diese Gewinnspiele zählen erst, wenn du den Link in der Bestätigungs-Mail anklickst:',
				...neueBestaetigungen.map((t) => `📩 ${t.titel ?? t.betreff}${t.link ? ': ' + t.link : ''}`)
			],
			'/'
		);
		if (ergebnis) log('Gesendet: ' + ergebnis);
	} catch (err) {
		log('E-Mail fehlgeschlagen: ' + String((err as Error).message));
	}
}

if (fremdeAbsender.length) {
	try {
		const ergebnis = await mailSenden(
			`⚠️ Fremde Firma schreibt an deinen Alias`,
			[
				'Diese Bestätigungs-Mails kommen nicht vom Veranstalter des Gewinnspiels. Deine Alias-Adresse wurde vermutlich weitergegeben oder woanders eingetragen. Bitte NICHT bestätigen:',
				...fremdeAbsender.map((t) => `⚠️ ${t}`)
			],
			'/'
		);
		if (ergebnis) log('Gesendet: ' + ergebnis);
	} catch (err) {
		log('E-Mail fehlgeschlagen: ' + String((err as Error).message));
	}
}

if (neueHinweise.length) {
	try {
		const ergebnis = await mailSenden(
			`📰 ${neueHinweise.length} neue${neueHinweise.length > 1 ? '' : 's'} Gewinnspiel${neueHinweise.length > 1 ? 'e' : ''} aus Newslettern`,
			[
				'In deinen Newslettern wurde auf diese Reise-Gewinnspiele hingewiesen. Sie stehen jetzt in der App (Details bitte auf der Seite prüfen):',
				...neueHinweise.map((h) => `📰 ${h.titel} (${h.von})${h.frist ? ', bis ' + h.frist.split('-').reverse().join('.') : ''}: ${h.link}`)
			],
			'/'
		);
		if (ergebnis) log('Gesendet: ' + ergebnis);
	} catch (err) {
		log('E-Mail fehlgeschlagen: ' + String((err as Error).message));
	}
}

// Push-Nachricht, falls Erinnerungen eingerichtet sind
if (neueTreffer.length && env.VAPID_PRIVATE_KEY) {
	webpush.setVapidDetails('mailto:' + imapUser, VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
	const echt = neueTreffer.filter((t) => !t.verdacht);
	const nachricht = {
		titel: echt.length ? `🏆 Mögliche${echt.length > 1 ? '' : 'r'} Gewinn${echt.length > 1 ? 'e' : ''}!` : '⚠️ Verdächtige Gewinn-Mail',
		text: (echt[0] ?? neueTreffer[0]).titel ?? (echt[0] ?? neueTreffer[0]).betreff,
		url: '/?ansicht=gewonnen'
	};
	const { data: abos } = await db.from('push_abos').select('*').eq('user_id', userId);
	for (const a of abos ?? []) {
		await webpush
			.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify(nachricht), { TTL: 86400 })
			.catch((e: Error) => log('Push fehlgeschlagen: ' + e.message));
	}
}
