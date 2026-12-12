import type { Gewinnspiel } from './model.ts';
import { toIso } from './model.ts';

function inTagen(n: number) {
	const d = new Date();
	d.setDate(d.getDate() + n);
	return toIso(d);
}

/** Beispieldaten fuer den Demo-Modus (erfunden) */
export function demoDaten(): Gewinnspiel[] {
	const basis = {
		quelle: 'Demo',
		notiz: null,
		erstellt_am: new Date().toISOString(),
		zuletzt_teilgenommen: null,
		werbung_pflicht: false,
		link: 'https://example.com'
	};
	return [
		{ ...basis, id: 'd1', titel: 'Kaffeevollautomat gewinnen', veranstalter: 'Bohnenglück', preis: 'Kaffeevollautomat', wert_eur: 899, kategorie: 'haushalt', art: 'formular', rhythmus: 'einmalig', einsendeschluss: inTagen(1), alias: 'bohnenglueck@geschmuckelt.de', status: 'neu' },
		{ ...basis, id: 'd2', titel: 'Adventskalender Türchen', veranstalter: 'Nordhaus Versand', preis: 'Täglich neue Preise', wert_eur: 250, kategorie: 'sonstiges', art: 'quiz', rhythmus: 'taeglich', einsendeschluss: inTagen(12), alias: 'nordhausversand@geschmuckelt.de', status: 'teilgenommen', zuletzt_teilgenommen: inTagen(-1) },
		{ ...basis, id: 'd3', titel: 'Wochenende an der Nordsee', veranstalter: 'Küstenreisen', preis: '2 Nächte für 2 Personen', wert_eur: 640, kategorie: 'reise', art: 'formular', rhythmus: 'einmalig', einsendeschluss: inTagen(6), alias: 'kuestenreisen@geschmuckelt.de', status: 'neu', werbung_pflicht: true },
		{ ...basis, id: 'd4', titel: 'Smartphone Verlosung', veranstalter: 'Technikwelt', preis: 'Smartphone 256 GB', wert_eur: 1099, kategorie: 'technik', art: 'social', rhythmus: 'einmalig', einsendeschluss: inTagen(20), alias: 'technikwelt@geschmuckelt.de', status: 'neu' },
		{ ...basis, id: 'd5', titel: '50 € Einkaufsgutschein', veranstalter: 'Marktfrisch', preis: 'Gutschein', wert_eur: 50, kategorie: 'geld', art: 'kassenbon', rhythmus: 'einmalig', einsendeschluss: inTagen(-3), alias: 'marktfrisch@geschmuckelt.de', status: 'gewonnen' }
	];
}
