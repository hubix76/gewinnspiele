-- Knopf "Mail anzeigen": Text der erkannten Mails speichern, solange die Karte offen ist
alter table public.mail_treffer add column if not exists text text;

-- Sobald eine Karte erledigt ist, wird der Mailtext automatisch geloescht
create or replace function public.mail_text_loeschen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.erledigt then new.text := null; end if;
  return new;
end $$;
drop trigger if exists mail_text_loeschen on public.mail_treffer;
create trigger mail_text_loeschen before insert or update on public.mail_treffer
  for each row execute function public.mail_text_loeschen();
