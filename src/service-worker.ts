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
