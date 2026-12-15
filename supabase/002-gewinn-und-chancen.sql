-- Gewinn-Verfolgung und "Lohnt sich"-Sortierung
alter table public.gewinnspiele
  add column if not exists anzahl_gewinne     integer check (anzahl_gewinne is null or anzahl_gewinne > 0),
  add column if not exists aufwand            text check (aufwand is null or aufwand in ('gering', 'mittel', 'hoch')),
  add column if not exists gewinn_schritt     text check (gewinn_schritt is null or gewinn_schritt in ('benachrichtigt', 'bestaetigt', 'erhalten')),
  add column if not exists gewinn_antwort_bis date;
