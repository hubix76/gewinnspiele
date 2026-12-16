// Schreibt die oeffentliche Supabase-Adresse fuer den Worker (laeuft nach "vite build")
import { writeFileSync } from 'node:fs';
const url = process.env.VITE_SUPABASE_URL ?? '';
const key = process.env.VITE_SUPABASE_ANON_KEY ?? '';
writeFileSync(
	new URL('../worker/konfig.ts', import.meta.url),
	`// Automatisch erzeugt beim Build\nexport const SUPABASE_URL = ${JSON.stringify(url)};\nexport const SUPABASE_ANON_KEY = ${JSON.stringify(key)};\n`
);
console.log('Worker-Konfiguration geschrieben' + (url ? '' : ' (ohne Supabase-URL)'));
