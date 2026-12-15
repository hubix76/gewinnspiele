-- Postfach-Auswertung: moegliche Gewinnbenachrichtigungen
create table if not exists public.mail_treffer (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  gewinnspiel_id uuid references public.gewinnspiele(id) on delete set null,
  message_id     text not null,
  empfaenger     text,
  absender       text,
  betreff        text,
  auszug         text,
  empfangen_am   timestamptz,
  verdacht       text,             -- Grund, falls es nach Fake aussieht
  erledigt       boolean not null default false,
  erstellt_am    timestamptz not null default now(),
  unique (user_id, message_id)
);

alter table public.mail_treffer enable row level security;
create policy "eigene treffer lesen"   on public.mail_treffer for select using (auth.uid() = user_id);
create policy "eigene treffer aendern" on public.mail_treffer for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, update on public.mail_treffer to authenticated;
grant select, insert on public.mail_treffer to service_role;
grant select on public.gewinnspiele to service_role;
