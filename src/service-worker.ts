/// <reference lib="webworker" />
// Minimaler Service Worker: macht die App installierbar (Voraussetzung fuer "Teilen" auf Android).
// Bewusst ohne Cache, damit nach jedem Deploy sofort die neue Version laedt.

const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', () => sw.skipWaiting());
sw.addEventListener('activate', (event) => event.waitUntil(sw.clients.claim()));
sw.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;
	event.respondWith(fetch(event.request));
});

// ---------- Erinnerungen ----------
sw.addEventListener('push', (event) => {
	let daten: { titel?: string; text?: string; url?: string } = {};
	try {
		daten = event.data?.json() ?? {};
	} catch {
		daten = { text: event.data?.text() };
	}
	event.waitUntil(
		sw.registration.showNotification(daten.titel ?? 'Gewinnspiele', {
			body: daten.text ?? '',
			icon: '/icon-192.png',
			badge: '/badge-96.png',
			tag: 'gewinnspiel-erinnerung',
			data: { url: daten.url ?? '/' }
		})
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const ziel = (event.notification.data as { url?: string })?.url ?? '/';
	event.waitUntil(
		sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenster) => {
			const offen = fenster.find((f) => new URL(f.url).origin === sw.location.origin);
			if (offen) return offen.focus().then((f) => f.navigate(ziel));
			return sw.clients.openWindow(ziel);
		})
	);
});
