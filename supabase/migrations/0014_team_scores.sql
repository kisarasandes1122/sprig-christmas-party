-- 0014_team_scores.sql
-- Phase 6C: live team scoreboard. The admin enters each team's points per game;
-- everyone sees the totals live. Also the final admin_reset_event (clears votes
-- and scores too). Safe to re-run.

create table if not exists public.games (
  id          text     primary key,
  name        text     not null,
  sort_order  smallint not null default 0
);

insert into public.games (id, name, sort_order) values
  ('guess_the_link', 'Guess the Link', 1),
  ('categories',     'Categories',     2),
  ('gk_trivia',      'GK Trivia',      3),
  ('bingo',          'Bingo',          4),
  ('beer_pong',      'Beer Pong',      5)
on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order;

create table if not exists public.team_scores (
  game_id     text        not null references public.games (id) on delete cascade,
  team_id     smallint    not null references public.teams (id) on delete cascade,
  points      integer     not null check (points between 0 and 999),
  updated_at  timestamptz not null default now(),
  primary key (game_id, team_id)
);

-- Public read, no public writes (writes go through admin_set_score).
alter table public.games enable row level security;
alter table public.team_scores enable row level security;
drop policy if exists "Public can read games" on public.games;
create policy "Public can read games" on public.games for select to anon, authenticated using (true);
drop policy if exists "Public can read team scores" on public.team_scores;
create policy "Public can read team scores" on public.team_scores for select to anon, authenticated using (true);
revoke all on public.games, public.team_scores from anon, authenticated;
grant select on public.games, public.team_scores to anon, authenticated;

-- Live updates for the scoreboard.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_scores'
     ) then
    alter publication supabase_realtime add table public.team_scores;
  end if;
end;
$$;

-- admin_set_score ---------------------------------------------------------------------
create or replace function public.admin_set_score(p_pin text, p_game_id text, p_team_id smallint, p_points integer)
returns public.team_scores
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.team_scores%rowtype;
begin
  perform public.require_admin(p_pin);
  if p_points is null or p_points not between 0 and 999 then
    raise exception 'Points must be 0 to 999' using errcode = '22023';
  end if;
  if not exists (select 1 from public.games where id = p_game_id) then
    raise exception 'Game not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.teams where id = p_team_id) then
    raise exception 'Team not found' using errcode = 'P0002';
  end if;

  insert into public.team_scores (game_id, team_id, points)
  values (p_game_id, p_team_id, p_points)
  on conflict (game_id, team_id) do update set points = excluded.points, updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.admin_set_score(text, text, smallint, integer) from public, anon, authenticated;
grant execute on function public.admin_set_score(text, text, smallint, integer) to anon, authenticated;

-- admin_reset_event: final version. Keeps: the teams with their names, the games
-- and the PIN. Removes: matches, photos, votes, scores and every guest (so their
-- Men/Women tags too); voting goes back to closed.
create or replace function public.admin_reset_event(p_pin text, p_confirm text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_matches  integer;
  v_photos   integer;
  v_people   integer;
  v_votes    integer;
  v_scores   integer;
begin
  perform public.require_admin(p_pin);
  if p_confirm is distinct from 'RESET EVENT DATA' then
    raise exception 'Type RESET EVENT DATA to confirm' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(7270001);

  delete from public.matches;
  get diagnostics v_matches = row_count;

  delete from public.photos;
  get diagnostics v_photos = row_count;

  delete from public.votes;
  get diagnostics v_votes = row_count;

  delete from public.team_scores;
  get diagnostics v_scores = row_count;

  delete from public.attendees;
  get diagnostics v_people = row_count;

  insert into public.settings (key, value) values ('vote_status', 'closed')
  on conflict (key) do update set value = excluded.value;

  insert into public.settings (key, value)
  values ('photo_purge_until', (now() + interval '15 minutes')::text)
  on conflict (key) do update set value = excluded.value;

  return json_build_object('matches', v_matches, 'photos', v_photos, 'attendees', v_people, 'votes', v_votes, 'scores', v_scores);
end;
$$;
