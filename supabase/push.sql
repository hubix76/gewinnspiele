-- Erinnerungen: Push-Abos pro Geraet
create table public.push_abos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  erstellt_am timestamptz not null default now()
);

alter table public.push_abos enable row level security;
create policy "eigene abos lesen"    on public.push_abos for select using (auth.uid() = user_id);
create policy "eigene abos anlegen"  on public.push_abos for insert with check (auth.uid() = user_id);
create policy "eigene abos loeschen" on public.push_abos for delete using (auth.uid() = user_id);

grant select, insert, delete on public.push_abos to authenticated;
grant select, delete on public.push_abos to service_role;
grant select on public.gewinnspiele to service_role;

-- Upsert aus der App braucht auch Update-Rechte
grant update on public.push_abos to authenticated;
drop policy if exists "eigene abos aendern" on public.push_abos;
create policy "eigene abos aendern" on public.push_abos
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
