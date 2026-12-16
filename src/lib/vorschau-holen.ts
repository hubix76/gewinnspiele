// Fragt beim eigenen Worker die ausgelesenen Angaben einer Gewinnspielseite ab
import { supabase } from './supabase.ts';
import type { Vorschau } from './vorschau.ts';

export async function vorschauHolen(link: string): Promise<{ link: string; vorschau: Vorschau } | { fehler: string }> {
	const { data } = await supabase.auth.getSession();
	const token = data.session?.access_token;
	if (!token) return { fehler: 'Nicht angemeldet' };
	try {
		const res = await fetch('/api/vorschau?url=' + encodeURIComponent(link), {
			headers: {
				authorization: `Bearer ${token}`,
				'x-apikey': (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? ''
			}
		});
		const json = await res.json().catch(() => ({}));
		if (!res.ok) return { fehler: json.fehler ?? `Fehler ${res.status}` };
		return json;
	} catch {
		return { fehler: 'Keine Verbindung' };
	}
}
