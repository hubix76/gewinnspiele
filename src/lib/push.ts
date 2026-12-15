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

export async function pushStatus(): Promise<'an' | 'aus' | 'blockiert' | 'nicht-moeglich'> {
	if (!pushMoeglich()) return 'nicht-moeglich';
	if (Notification.permission === 'denied') return 'blockiert';
	const reg = await navigator.serviceWorker.ready;
	return (await reg.pushManager.getSubscription()) ? 'an' : 'aus';
}

export async function pushEinschalten(): Promise<string | null> {
	if (!pushMoeglich()) return 'Dieses Gerät oder dieser Browser unterstützt keine Benachrichtigungen.';
	const erlaubnis = await Notification.requestPermission();
	if (erlaubnis !== 'granted') return 'Benachrichtigungen wurden nicht erlaubt.';
	const reg = await navigator.serviceWorker.ready;
	const abo =
		(await reg.pushManager.getSubscription()) ??
		(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
	const j = abo.toJSON();
	const { error } = await supabase
		.from('push_abos')
		.upsert({ endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, { onConflict: 'endpoint' });
	return error ? 'Speichern fehlgeschlagen: ' + error.message : null;
}

export async function pushAusschalten(): Promise<void> {
	if (!pushMoeglich()) return;
	const reg = await navigator.serviceWorker.ready;
	const abo = await reg.pushManager.getSubscription();
	if (!abo) return;
	await supabase.from('push_abos').delete().eq('endpoint', abo.endpoint);
	await abo.unsubscribe();
}
