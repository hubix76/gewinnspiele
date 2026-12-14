-- Gewinnspiel-Verwaltung: Schema fuer Supabase
-- Im Supabase-Dashboard unter "SQL Editor" komplett einfuegen und ausfuehren.

create type gs_status as enum ('neu', 'teilgenommen', 'gewonnen', 'verloren', 'abgelaufen', 'ignoriert');
create type gs_kategorie as enum ('technik', 'reise', 'geld', 'haushalt', 'auto', 'sonstiges');
create type gs_art as enum ('formular', 'quiz', 'kassenbon', 'social', 'sonstiges');
create type gs_rhythmus as enum ('einmalig', 'taeglich', 'woechentlich');

create table public.gewinnspiele (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titel           text not null,
  veranstalter    text not null,
  preis           text,
  wert_eur        integer check (wert_eur is null or wert_eur >= 0),
  kategorie       gs_kategorie not null default 'sonstiges',
  art             gs_art not null default 'formular',
  rhythmus        gs_rhythmus not null default 'einmalig',
  link            text,
  quelle          text,
  einsendeschluss date,
  alias           text,
  werbung_pflicht boolean not null default false,
  status          gs_status not null default 'neu',
  zuletzt_teilgenommen date,
  notiz           text,
  erstellt_am     timestamptz not null default now(),
  geaendert_am    timestamptz not null default now()
);

create index gewinnspiele_user_idx on public.gewinnspiele (user_id, einsendeschluss);

-- geaendert_am automatisch setzen
create or replace function public.set_geaendert_am()
returns trigger language plpgsql as $$
begin
  new.geaendert_am := now();
  return new;
end $$;

create trigger gewinnspiele_geaendert
before update on public.gewinnspiele
for each row execute function public.set_geaendert_am();

-- Row Level Security: jeder sieht und bearbeitet nur seine eigenen Eintraege
alter table public.gewinnspiele enable row level security;

create policy "eigene lesen"     on public.gewinnspiele for select using (auth.uid() = user_id);
create policy "eigene anlegen"   on public.gewinnspiele for insert with check (auth.uid() = user_id);
create policy "eigene aendern"   on public.gewinnspiele for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "eigene loeschen"  on public.gewinnspiele for delete using (auth.uid() = user_id);

-- Neuere Supabase-Projekte vergeben keine Tabellenrechte mehr automatisch
grant select, insert, update, delete on public.gewinnspiele to authenticated;

-- Fuer den automatischen Import per GitHub Action (Secret Key = Rolle service_role)
grant select, insert, update on public.gewinnspiele to service_role;
