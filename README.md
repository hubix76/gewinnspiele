# Gewinnspiele (gewinn.geschmuckelt.de)

Mobile-first Web-App zum Verwalten von Gewinnspielen. SvelteKit 3 (Svelte 5) als reine Client-App, Daten und Login über Supabase, Hosting auf Cloudflare Pages.

Ohne Supabase-Zugangsdaten startet die App im **Demo-Modus** mit Beispieldaten im Browser.

## Lokal starten

```bash
npm install
cp .env.example .env   # Werte eintragen, sonst Demo-Modus
npm run dev
```

## 1. Supabase einrichten

1. Auf supabase.com ein neues Projekt anlegen (Region: Frankfurt).
2. **SQL Editor**: Inhalt von `supabase/schema.sql` einfügen und ausführen.
3. **Authentication > Sign In / Providers**: „Allow new users to sign up“ **ausschalten**. So kann sich niemand außer dir registrieren.
4. **Authentication > Users > Add user**: deine E-Mail und ein Passwort anlegen, „Auto Confirm User“ anhaken.
5. **Project Settings > API**: `Project URL` und `anon public` Key kopieren (für Schritt 2).

Hinweis: Kostenlose Supabase-Projekte werden nach etwa einer Woche ohne Nutzung pausiert. Im Dashboard per Klick wieder aktivieren.

## 2. Cloudflare (Workers mit statischen Assets)

Die Datei `wrangler.jsonc` ist schon vorbereitet. Im Dashboard: Workers & Pages > Create > Repository importieren. Build command `npm run build`, Deploy command `npx wrangler deploy`. Die `VITE_*`-Werte als **Build-Variablen** anlegen (Settings > Build > Variables and secrets), nicht als Laufzeit-Variablen.

### Alternative: Cloudflare Pages

1. Code in ein (privates) GitHub-Repo pushen.
2. Cloudflare Dashboard > Workers & Pages > Create > Pages > mit GitHub verbinden, Repo wählen.
3. Build-Einstellungen:
   - Framework preset: SvelteKit (oder None)
   - Build command: `npm run build`
   - Output directory: `build`
4. Environment variables (Production):
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public Key
   - `VITE_ALIAS_DOMAIN` = `geschmuckelt.de`
   - `NODE_VERSION` = `22`
5. Deploy. Danach unter **Custom domains** `gewinn.geschmuckelt.de` hinzufügen.

## 3. DNS bei goneo

Kundencenter > Domain > DNS Eintrag hinzufügen:

| Hostname | Typ | Ziel |
|---|---|---|
| gewinn.geschmuckelt.de | CNAME | `<dein-projekt>.pages.dev` |

Den genauen Zielnamen zeigt Cloudflare beim Hinzufügen der Custom Domain an. Bestehende Einträge (MX, SPF, DKIM) nicht anfassen.

## E-Mail-Aliase

Catch-all bei goneo leitet alle unbekannten Adressen `@geschmuckelt.de` an `gewinn@geschmuckelt.de`. Die App schlägt den Alias automatisch aus dem Veranstalter vor (z. B. „Dr. Oetker GmbH“ wird `droetker@geschmuckelt.de`). Ein Alias pro Veranstalter, nie mehrere für dasselbe Gewinnspiel.

## Struktur

```
supabase/schema.sql      Tabelle, Enums, Row Level Security
src/lib/model.ts         Typen, Labels, Datums- und Statuslogik
src/lib/store.svelte.ts  Laden/Speichern (Supabase oder Demo)
src/lib/alias.ts         Alias-Generator
src/lib/Karte.svelte     Gewinnspiel-Karte
src/lib/Editor.svelte    Formular (Bottom Sheet)
src/lib/Login.svelte     Login
src/routes/+page.svelte  Liste, Statistik, Filter
```

## Ideen für später

- Cloudflare Worker: Link einfügen, Titel und Frist automatisch auslesen
- Tägliche Erinnerung an fällige Gewinnspiele
- Statistik: Spam pro Alias, Gewinnquote pro Kategorie

## Automatischer Import (Wochensuche)

Die geplante Wochensuche legt ihre Liste als `imports/JJJJ-MM-TT.json` ins Repo. Die GitHub Action `Gewinnspiele importieren` traegt sie dann in Supabase ein (Duplikate werden uebersprungen, geaenderte Links/Fristen aktualisiert).

Einmalig einrichten, GitHub > Repo > Settings > Secrets and variables > Actions > New repository secret:

| Name | Wert |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SECRET_KEY` | Secret key (`sb_secret_...`) aus Supabase |
| `IMPORT_USER_ID` | User UID aus Supabase > Authentication > Users |

In Supabase einmal ausfuehren:

```sql
grant select, insert, update on public.gewinnspiele to service_role;
```

Hinweis: Geloeschte Eintraege koennen bei einem spaeteren Import wiederkommen. Besser auf "Ignoriert" setzen.

## Erinnerungen (Push)

Die GitHub Action `Tägliche Erinnerung` schickt jeden Morgen eine Push-Nachricht, wenn Gewinnspiele heute fällig sind oder heute/morgen enden.

Einmalig einrichten:

1. In Supabase `supabase/push.sql` ausführen.
2. GitHub > Actions > "Push-Schlüssel erzeugen (einmalig)" > Run workflow. Den privaten Schlüssel aus der Zusammenfassung des Laufs als Secret `VAPID_PRIVATE_KEY` anlegen. Dazu die Secrets `SUPABASE_URL` und `SUPABASE_SECRET_KEY`.
3. In der App auf die Glocke tippen und Benachrichtigungen erlauben.
4. Test: GitHub > Actions > Tägliche Erinnerung > Run workflow.

## Postfach-Auswertung

Die GitHub Action `Postfach prüfen` liest alle 3 Stunden per IMAP das Postfach `gewinn@geschmuckelt.de` (Posteingang und Spam) und meldet mögliche Gewinnbenachrichtigungen in der App. Verdächtige Mails (Gebühren, Kontodaten, falscher Alias) werden rot markiert. Nichts wird automatisch als gewonnen gesetzt.

Einmalig einrichten:

1. In Supabase `supabase/003-postfach.sql` ausführen.
2. GitHub Secrets: `IMAP_PASSWORT` (Passwort des Postfachs gewinn@), dazu `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `IMPORT_USER_ID`.
3. Test: Actions > Postfach prüfen > Run workflow (prüft standardmäßig 14 Tage zurück).

## Erinnerungen per E-Mail

Zusätzlich oder statt Push: Secret `ERINNERUNG_EMAIL` mit der Empfängeradresse anlegen. Verschickt wird über `gewinn@geschmuckelt.de` (goneo SMTP, nutzt `IMAP_PASSWORT`). Gilt für die tägliche Erinnerung und für neue Treffer aus dem Postfach.

## Aufräumen und Newsletter

- Absagen ("leider nicht gewonnen") aus dem Postfach setzen das passende Gewinnspiel auf "Nicht gewonnen".
- 6 Wochen nach Fristende ohne Gewinnnachricht setzt die tägliche Erinnerung "Teilgenommen" auf "Nicht gewonnen".
- Newsletter-Absender mit Abmeldelink (List-Unsubscribe) werden gesammelt. Ist das zugehörige Gewinnspiel vorbei, schlägt die App das Abbestellen vor. Einrichtung: `supabase/005-newsletter.sql`.
