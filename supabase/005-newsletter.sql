-- Newsletter-Abmeldung: Absender mit Abmeldelink, erkannt aus dem Postfach
create table if not exists public.newsletter (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  domain         text not null,
  absender       text,
  name           text,
  alias          text,
  gewinnspiel_id uuid references public.gewinnspiele(id) on delete set null,
  abmelde_link   text,
  abmelde_mail   text,
  anzahl         integer not null default 1,
  letzte_mail    timestamptz,
  status         text not null default 'aktiv' check (status in ('aktiv', 'abgemeldet', 'behalten')),
  erstellt_am    timestamptz not null default now(),
  unique (user_id, domain)
);
alter table public.newsletter enable row level security;
drop policy if exists "eigene newsletter lesen" on public.newsletter;
drop policy if exists "eigene newsletter aendern" on public.newsletter;
create policy "eigene newsletter lesen"   on public.newsletter for select using (auth.uid() = user_id);
create policy "eigene newsletter aendern" on public.newsletter for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, update on public.newsletter to authenticated;
grant select, insert, update on public.newsletter to service_role;
