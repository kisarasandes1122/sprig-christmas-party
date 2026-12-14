-- seed.sql
-- Five teams and their leaders. Safe to re-run (upserts).
-- Team names are placeholders: rename freely, ids must stay 1-5.
--
-- Colours: two from the poster palette (electric blue, silver) plus accents
-- so teams are easy to tell apart on a projector. Silver is a darker shade
-- than the poster's #C9D1DB so it stays readable on the cream background.

insert into public.teams (id, name, leader, color, sort_order) values
  (1, 'Disco Infernos',  'Kaush',  '#1E5BFF', 1),  -- electric blue
  (2, 'Funky Flares',    'Chris',  '#D6247F', 2),  -- magenta
  (3, 'Golden Grooves',  'Sajith', '#D99A00', 3),  -- gold
  (4, 'Teal Fever',      'Lihini', '#0E9F9A', 4),  -- teal
  (5, 'Silver Sequins',  'Salmi',  '#7F8C9E', 5)   -- silver
on conflict (id) do update
set name = excluded.name,
    leader = excluded.leader,
    color = excluded.color,
    sort_order = excluded.sort_order;

insert into public.attendees (name, team_id, is_leader)
select t.leader, t.id, true
from public.teams t
on conflict ((lower(name))) do update
set team_id = excluded.team_id,
    is_leader = true;
