-- Spam-Melder: welche Mails kommen an welchen Alias, und passt der Absender zum Veranstalter?
create table if not exists public.alias_post (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  message_id     text not null,
  alias          text not null,
  gewinnspiel_id uuid references public.gewinnspiele(id) on delete set null,
  absender       text,
  absender_name  text,
  domain         text,
  betreff        text,
  empfangen_am   timestamptz,
  passt          boolean not null,
  erstellt_am    timestamptz not null default now(),
  unique (user_id, message_id)
);
alter table public.alias_post enable row level security;
drop policy if exists "eigene alias_post lesen" on public.alias_post;
create policy "eigene alias_post lesen" on public.alias_post for select using (auth.uid() = user_id);
grant select on public.alias_post to authenticated;
grant select, insert on public.alias_post to service_role;

-- Gesperrte Aliasse: Mails dorthin verschiebt die Postfach-Pruefung in den Ordner "Gesperrt"
create table if not exists public.alias_sperre (
  user_id     uuid not null references auth.users(id) on delete cascade,
  alias       text not null,
  erstellt_am timestamptz not null default now(),
  primary key (user_id, alias)
);
alter table public.alias_sperre enable row level security;
drop policy if exists "eigene sperren lesen" on public.alias_sperre;
drop policy if exists "eigene sperren anlegen" on public.alias_sperre;
drop policy if exists "eigene sperren loeschen" on public.alias_sperre;
create policy "eigene sperren lesen"    on public.alias_sperre for select using (auth.uid() = user_id);
create policy "eigene sperren anlegen"  on public.alias_sperre for insert with check (auth.uid() = user_id);
create policy "eigene sperren loeschen" on public.alias_sperre for delete using (auth.uid() = user_id);
grant select, insert, delete on public.alias_sperre to authenticated;
grant select on public.alias_sperre to service_role;
