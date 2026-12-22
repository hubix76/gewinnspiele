// Cloudflare Worker: liefert die App aus und bietet /api/vorschau zum Auslesen einer Gewinnspielseite.
import { seiteAuswerten } from '../src/lib/vorschau.ts';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './konfig.ts';

interface Env {
	ASSETS: { fetch: (req: Request) => Promise<Response> };
	/** GitHub-Schluessel (nur "Actions: Read and write" fuer hubix76/gewinnspiele), als Secret in Cloudflare */
	GITHUB_TOKEN?: string;
}

// Zeitplan: GitHub startet geplante Ablaeufe oft Stunden zu spaet, Cloudflare auf die Minute.
// Die Uhrzeiten hier sind UTC (Winter: Berlin = UTC+1). Muss zu "triggers.crons" in wrangler.jsonc passen.
const ZEITPLAN: Record<string, string[]> = {
	'41 5-21/2 * * *': ['postfach.yml'], // 6:41 bis 22:41 Uhr alle 2 Stunden
	'17 6 * * *': ['erinnerung.yml'], // 7:17 Uhr
	'23 5 * * *': ['feeds.yml'] // 6:23 Uhr
};

async function workflowStarten(env: Env, datei: string): Promise<void> {
	if (!env.GITHUB_TOKEN) {
		console.log(`Kein GITHUB_TOKEN gesetzt, ${datei} nicht gestartet`);
		return;
	}
	const res = await fetch(`https://api.github.com/repos/hubix76/gewinnspiele/actions/workflows/${datei}/dispatches`, {
		method: 'POST',
		headers: {
			authorization: `Bearer ${env.GITHUB_TOKEN}`,
			accept: 'application/vnd.github+json',
			'user-agent': 'gewinnspiele-worker',
			'x-github-api-version': '2022-11-28'
		},
		body: JSON.stringify({ ref: 'main' })
	});
	console.log(`${datei}: ${res.status} ${res.status === 204 ? 'gestartet' : await res.text()}`);
}

const geprueft = new Map<string, number>(); // Token -> gueltig bis (ms)

function json(daten: unknown, status = 200): Response {
	return new Response(JSON.stringify(daten), {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
	});
}

/** Nur angemeldete Nutzer der eigenen App duerfen Seiten auslesen lassen */
async function angemeldet(req: Request): Promise<boolean> {
	const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
	if (!token) return false;
	// Adresse aus dem Build; falls die fehlt, aus dem Token (nur echte Supabase-Projekte)
	let basis = SUPABASE_URL;
	let apikey = SUPABASE_ANON_KEY || req.headers.get('x-apikey') || '';
	if (!basis) {
		try {
			const iss = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).iss as string;
			const u = new URL(iss);
			if (!u.hostname.endsWith('.supabase.co')) return false;
			basis = u.origin;
		} catch {
			return false;
		}
	}
	if (!apikey) return false;
	const bis = geprueft.get(token);
	if (bis && bis > Date.now()) return true;
	const res = await fetch(`${basis}/auth/v1/user`, {
		headers: { authorization: `Bearer ${token}`, apikey }
	});
	if (!res.ok) return false;
	if (geprueft.size > 200) geprueft.clear();
	geprueft.set(token, Date.now() + 10 * 60 * 1000);
	return true;
}

function ohneTracking(url: string): string {
	try {
		const u = new URL(url);
		for (const k of [...u.searchParams.keys()])
			if (/^(?:utm_|_hs|hsenc|hsmi|xnpe_|mc_|fbclid|gclid|ecid|sc_|trk|wt_)/i.test(k)) u.searchParams.delete(k);
		return u.toString();
	} catch {
		return url;
	}
}

async function vorschau(req: Request): Promise<Response> {
	if (!(await angemeldet(req))) return json({ fehler: 'Nicht angemeldet' }, 401);
	const ziel = new URL(req.url).searchParams.get('url') ?? '';
	let u: URL;
	try {
		u = new URL(ziel);
	} catch {
		return json({ fehler: 'Ungültiger Link' }, 400);
	}
	if (!/^https?:$/.test(u.protocol) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(u.hostname))
		return json({ fehler: 'Ungültiger Link' }, 400);

	let res: Response;
	try {
		res = await fetch(u.toString(), {
			redirect: 'follow',
			headers: {
				'user-agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36',
				'accept': 'text/html,application/xhtml+xml',
				'accept-language': 'de-DE,de;q=0.9'
			},
			signal: AbortSignal.timeout(12000)
		});
	} catch {
		return json({ fehler: 'Seite nicht erreichbar' }, 502);
	}
	const typ = res.headers.get('content-type') ?? '';
	if (!res.ok || !typ.includes('html')) {
		await res.body?.cancel();
		return json({ fehler: res.ok ? 'Keine Webseite' : `Seite antwortet mit ${res.status}` }, 502);
	}
	// Hoechstens ~1,5 MB lesen
	const reader = res.body!.getReader();
	const teile: Uint8Array[] = [];
	let groesse = 0;
	while (groesse < 1_500_000) {
		const { done, value } = await reader.read();
		if (done) break;
		teile.push(value);
		groesse += value.length;
	}
	await reader.cancel().catch(() => {});
	const zeichensatz = typ.match(/charset=([\w-]+)/i)?.[1]?.toLowerCase() ?? 'utf-8';
	let decoder: TextDecoder;
	try {
		decoder = new TextDecoder(zeichensatz);
	} catch {
		decoder = new TextDecoder('utf-8');
	}
	const html = decoder.decode(
		teile.reduce((a, b) => {
			const c = new Uint8Array(a.length + b.length);
			c.set(a);
			c.set(b, a.length);
			return c;
		}, new Uint8Array())
	);
	const endUrl = ohneTracking(res.url || u.toString());
	return json({ link: endUrl, vorschau: seiteAuswerten(html, endUrl) });
}

export default {
	async fetch(req: Request, env: Env): Promise<Response> {
		const pfad = new URL(req.url).pathname;
		if (pfad === '/api/vorschau' && req.method === 'GET') return vorschau(req);
		if (pfad.startsWith('/api/')) return json({ fehler: 'Unbekannt' }, 404);
		return env.ASSETS.fetch(req);
	},

	async scheduled(controller: { cron: string }, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }): Promise<void> {
		for (const datei of ZEITPLAN[controller.cron] ?? []) ctx.waitUntil(workflowStarten(env, datei));
	}
};
