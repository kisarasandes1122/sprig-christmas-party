-- seed.sql
-- The five teams. Safe to re-run.
-- Team names are placeholders: rename them in Admin -> Teams. Ids must stay 1-5.
--
-- Colours: two from the poster palette (electric blue, silver) plus accents
-- so teams are easy to tell apart on a projector. Silver is a darker shade
-- than the poster's #C9D1DB so it stays readable on the cream background.

insert into public.teams (id, name, color, sort_order) values
  (1, 'Disco Infernos',  '#1E5BFF', 1),  -- electric blue
  (2, 'Funky Flares',    '#D6247F', 2),  -- magenta
  (3, 'Golden Grooves',  '#D99A00', 3),  -- gold
  (4, 'Teal Fever',      '#0E9F9A', 4),  -- teal
  (5, 'Silver Sequins',  '#7F8C9E', 5)   -- silver
on conflict (id) do update
set color = excluded.color,
    sort_order = excluded.sort_order;
-- Names are only set the first time: re-running keeps names edited in Admin.
-- Leaders are chosen on the day (Admin -> Teams), not seeded.
