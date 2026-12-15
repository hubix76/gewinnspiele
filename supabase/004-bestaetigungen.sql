-- Postfach: auch "Bitte bestaetigen"-Mails (Double-Opt-in) erfassen
alter table public.mail_treffer
  add column if not exists art  text not null default 'gewinn' check (art in ('gewinn', 'bestaetigung')),
  add column if not exists link text;
