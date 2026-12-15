// Verschickt Erinnerungen per E-Mail ueber das Gewinnspiel-Postfach (goneo SMTP).
// Umgebung: IMAP_PASSWORT, optional IMAP_USER (Standard gewinn@geschmuckelt.de), SMTP_HOST (Standard smtp.goneo.de),
//           ERINNERUNG_EMAIL (Empfaenger; ohne diesen Wert wird keine Mail verschickt)
import * as nodemailer from 'nodemailer';

const APP_URL = 'https://gewinnspiele.hubix76.workers.dev';

export async function mailSenden(betreff: string, zeilen: string[], pfad = '/'): Promise<string | null> {
	const an = process.env.ERINNERUNG_EMAIL;
	const user = process.env.IMAP_USER || 'gewinn@geschmuckelt.de';
	if (!an || !process.env.IMAP_PASSWORT) return null; // nicht eingerichtet: still ueberspringen
	const transport = nodemailer.createTransport({
		host: process.env.SMTP_HOST || 'smtp.goneo.de',
		port: 465,
		secure: true,
		auth: { user, pass: process.env.IMAP_PASSWORT }
	});
	const link = APP_URL + pfad;
	await transport.sendMail({
		from: `"Gewinnspiele" <${user}>`,
		to: an,
		subject: betreff,
		text: [...zeilen, '', 'Zur App: ' + link].join('\n'),
		html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5">
			${zeilen.map((z) => `<p style="margin:0 0 6px">${z.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!)}</p>`).join('')}
			<p style="margin:16px 0 0"><a href="${link}" style="background:#14532d;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block">Zur App</a></p>
		</div>`
	});
	return 'Mail an ' + an.replace(/(.{2}).*(@.*)/, '$1…$2');
}
