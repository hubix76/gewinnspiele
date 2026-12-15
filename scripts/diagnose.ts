// Zeigt die letzten Mails im Gewinnspiel-Postfach (Absender, Betreff, Datum) und Details zu Unzustellbarkeitsnachrichten.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';

const client = new ImapFlow({
	host: process.env.IMAP_HOST || 'imap.goneo.de',
	port: 993,
	secure: true,
	auth: { user: process.env.IMAP_USER || 'gewinn@geschmuckelt.de', pass: process.env.IMAP_PASSWORT ?? '' },
	logger: false
});
await client.connect();
for (const pfad of ['INBOX', 'INBOX.Junk']) {
	const lock = await client.getMailboxLock(pfad);
	try {
		const uids = ((await client.search({ since: new Date(Date.now() - 2 * 86400000) }, { uid: true })) || []).slice(-10);
		console.log(`## ${pfad}: ${uids.length} Mails`);
		for await (const m of client.fetch(uids, { source: true }, { uid: true })) {
			const mail = await simpleParser(m.source as Buffer);
			const von = mail.from?.text ?? '';
			console.log(`- ${mail.date?.toISOString()} | ${von} | ${mail.subject} | List-Unsubscribe: ${mail.headers.get('list-unsubscribe') ? 'ja' : 'nein'}`);
			if (/mailer-daemon|postmaster|undeliver|unzustellbar|returned|failure|delivery status/i.test(von + ' ' + (mail.subject ?? ''))) {
				const text = (mail.text ?? '').replace(/\s+/g, ' ');
				const grund = text.match(/(5\d\d[ .-][\d.]+ .{0,300})/)?.[1] ?? text.slice(0, 600);
				console.log('  Grund: ' + grund);
			}
		}
	} finally {
		lock.release();
	}
}
await client.logout();
