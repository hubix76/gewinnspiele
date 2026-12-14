// import.meta.env gibt es nur im Vite-Build, nicht im Node-Importskript
const DOMAIN =
	((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ALIAS_DOMAIN as string | undefined) ||
	(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ALIAS_DOMAIN ||
	'geschmuckelt.de';

/** Macht aus "Dr. Oetker GmbH & Co. KG" -> "droetker" */
export function slug(text: string): string {
	return text
		.toLowerCase()
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/ß/g, 'ss')
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/\b(gmbh|ag|kg|co|se|ug|ohg|e\.?v|inc|ltd|deutschland|germany)\b/g, '')
		.replace(/[^a-z0-9]+/g, '')
		.slice(0, 30);
}

export function aliasFuer(veranstalter: string): string {
	const s = slug(veranstalter);
	return s ? `${s}@${DOMAIN}` : '';
}

export const aliasDomain = DOMAIN;
