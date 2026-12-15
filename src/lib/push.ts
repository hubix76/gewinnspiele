import { supabase } from './supabase.ts';

import { VAPID_PUBLIC_KEY } from './push-key.ts';

export const pushMoeglich = () =>
	typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
	const pad = '='.repeat((4 - (b64.length % 4)) % 4);
	const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
	const out = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

/** Wartet auf den Service Worker, aber nicht ewig (sonst haengt die Glocke still) */
async function swBereit(ms = 6000): Promise<ServiceWorkerRegistration> {
	const reg = await Promise.race([
		navigator.serviceWorker.ready,
		new Promise<null>((r) => setTimeout(() => r(null), ms))
	]);
	if (reg) return reg;
	// Noch nicht registriert: selbst anmelden und erneut warten
	await navigator.serviceWorker.register('/service-worker.js', { type: 'module' }).catch(() => {});
	const reg2 = await Promise.race([
		navigator.serviceWorker.ready,
		new Promise<null>((r) => setTimeout(() => r(null), ms))
	]);
	if (!reg2) throw new Error('Der Hintergrunddienst der App startet nicht. Bitte App schließen und neu öffnen.');
	return reg2;
}

export async function pushStatus(): Promise<'an' | 'aus' | 'blockiert' | 'nicht-moeglich'> {
	try {
		if (!pushMoeglich()) return 'nicht-moeglich';
		if (Notification.permission === 'denied') return 'blockiert';
		const reg = await swBereit(3000);
		return (await reg.pushManager.getSubscription()) ? 'an' : 'aus';
	} catch {
		return 'aus';
	}
}

export async function pushEinschalten(): Promise<string | null> {
	let schritt = 'Prüfen';
	try {
		if (!pushMoeglich()) return 'Dieses Gerät oder dieser Browser unterstützt keine Benachrichtigungen.';
		schritt = 'Erlaubnis';
		const erlaubnis = await Notification.requestPermission();
		if (erlaubnis !== 'granted') return 'Benachrichtigungen wurden nicht erlaubt (' + erlaubnis + ').';
		schritt = 'Hintergrunddienst';
		const reg = await swBereit();
		schritt = 'Anmelden beim Push-Dienst';
		let abo = await reg.pushManager.getSubscription();
		// Altes Abo mit anderem Schluessel verwerfen
		const key = abo?.options?.applicationServerKey;
		if (abo && key && btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== VAPID_PUBLIC_KEY) {
			await abo.unsubscribe();
			abo = null;
		}
		abo ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
		schritt = 'Speichern';
		const j = abo.toJSON();
		const { error } = await supabase
			.from('push_abos')
			.upsert({ endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, { onConflict: 'endpoint' });
		return error ? 'Speichern fehlgeschlagen: ' + error.message : null;
	} catch (e) {
		return `Fehler bei „${schritt}“: ${(e as Error)?.message ?? String(e)}`;
	}
}

export async function pushAusschalten(): Promise<void> {
	if (!pushMoeglich()) return;
	const reg = await swBereit();
	const abo = await reg.pushManager.getSubscription();
	if (!abo) return;
	await supabase.from('push_abos').delete().eq('endpoint', abo.endpoint);
	await abo.unsubscribe();
}

/** Vorhandene Browser-Anmeldung in der Datenbank sicherstellen (z. B. nach frueherem Speicherfehler) */
export async function pushAbgleichen(): Promise<void> {
	try {
		if (!pushMoeglich() || Notification.permission !== 'granted') return;
		const reg = await swBereit(3000);
		const abo = await reg.pushManager.getSubscription();
		if (!abo) return;
		const j = abo.toJSON();
		await supabase
			.from('push_abos')
			.upsert({ endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, { onConflict: 'endpoint' });
	} catch {
		/* still: naechster Start versucht es erneut */
	}
}
