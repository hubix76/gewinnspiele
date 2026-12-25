/** Teile eines Mailtexts: normaler Text oder ein Link (nur http/https) */
export type TextTeil = { text: string; url?: string; host?: string };

export function textTeile(text: string): TextTeil[] {
	const teile: TextTeil[] = [];
	let ab = 0;
	for (const m of text.matchAll(/https?:\/\/[^\s<>"\])]+/gi)) {
		const roh = m[0].replace(/[.,;:!?]+$/, '');
		let host: string;
		try {
			host = new URL(roh).hostname.replace(/^www\./, '');
		} catch {
			continue;
		}
		if (m.index > ab) teile.push({ text: text.slice(ab, m.index) });
		teile.push({ text: roh, url: roh, host });
		ab = m.index + roh.length;
	}
	if (ab < text.length) teile.push({ text: text.slice(ab) });
	return teile;
}
