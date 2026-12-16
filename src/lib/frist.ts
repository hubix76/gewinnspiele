// Fristen in deutschem Fliesstext erkennen (Postfach-Pruefung und Link-Vorschau)

const MONATE: Record<string, number> = {
	januar: 1, jänner: 1, februar: 2, märz: 3, april: 4, mai: 5, juni: 6, juli: 7,
	august: 8, september: 9, oktober: 10, november: 11, dezember: 12
};

/** Alle Fristen im Text ("bis 31.12.2026", "Teilnahmeschluss: 6. Januar", "bis zum 24.12.") als YYYY-MM-DD, in Textreihenfolge */
export function fristenFinden(text: string, heute = new Date()): string[] {
	const vor = /(?:bis(?: zum| einschließlich)?|teilnahmeschluss|einsendeschluss|endet am|läuft bis|deadline)[:\s]*/iu.source;
	const jahrDazu = (t: number, m: number, j?: string) => {
		if (m < 1 || m > 12 || t < 1 || t > 31) return null;
		let jahr = j ? Number(j.length === 2 ? '20' + j : j) : heute.getFullYear();
		if (!j && new Date(jahr, m - 1, t) < new Date(heute.getFullYear(), heute.getMonth(), heute.getDate())) jahr++;
		return `${jahr}-${String(m).padStart(2, '0')}-${String(t).padStart(2, '0')}`;
	};
	const treffer: { pos: number; datum: string | null }[] = [];
	for (const z of text.matchAll(new RegExp(vor + String.raw`(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d{2})\b)?`, 'giu')))
		treffer.push({ pos: z.index ?? 0, datum: jahrDazu(Number(z[1]), Number(z[2]), z[3]) });
	for (const w of text.matchAll(new RegExp(vor + String.raw`(\d{1,2})\.\s?(januar|jänner|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember)(?:\s(\d{4}))?`, 'giu')))
		treffer.push({ pos: w.index ?? 0, datum: jahrDazu(Number(w[1]), MONATE[w[2].toLowerCase()], w[3]) });
	return treffer.sort((a, b) => a.pos - b.pos).map((t) => t.datum).filter((d): d is string => !!d);
}

export function fristFinden(text: string, heute = new Date()): string | null {
	return fristenFinden(text, heute)[0] ?? null;
}

