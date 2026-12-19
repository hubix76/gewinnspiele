// Durchsucht die Gewinnspiel-Liste in der Datenbank (alle Felder) und gibt Treffer aus.
// Aufruf: node --experimental-strip-types scripts/suchen.ts "sinsheim"
import { createClient } from '@supabase/supabase-js';

const q = (process.argv[2] ?? '').toLowerCase().trim();
if (!q) throw new Error('Suchbegriff fehlt');
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
if (q === 'spam') {
	// Spam-Melder pruefen: fremde Absender pro Alias
	const { data: p, error: e } = await db.from('alias_post').select('alias, domain, absender_name, betreff').eq('user_id', process.env.IMPORT_USER_ID!).eq('passt', false);
	if (e) throw e;
	for (const x of p ?? []) console.log(`- ${x.alias} <- ${x.domain} (${x.absender_name ?? ''}): ${x.betreff}`);
	process.exit(0);
}
const { data, error } = await db.from('gewinnspiele').select('*').eq('user_id', process.env.IMPORT_USER_ID!);
if (error) throw error;
// Mehrere Begriffe mit | trennen ("rewe|europarcs")
const begriffe = q.split('|').map((b) => b.trim()).filter(Boolean);
const treffer = (data ?? []).filter((g) =>
	Object.entries(g)
		.filter(([k]) => !['alias', 'user_id', 'id'].includes(k))
		.some(([, v]) => typeof v === 'string' && begriffe.some((b) => v.toLowerCase().includes(b)))
);
console.log(`${treffer.length} Treffer für "${q}" (von ${data?.length ?? 0} Einträgen):`);
for (const g of treffer)
	console.log(`- ${g.titel} | ${g.veranstalter} | Status ${g.status} | bis ${g.einsendeschluss ?? '?'} | ${g.preis ?? ''} | ${g.link ?? ''}`);
