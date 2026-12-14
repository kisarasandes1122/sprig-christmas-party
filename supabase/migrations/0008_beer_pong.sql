-- 0008_beer_pong.sql
-- Beer pong: round-robin schedule, results, standings and the Final.
--
-- Scoring: score = cups made. A normal game ends at 10 cups, so the winner has
-- exactly 10 and the loser 0 to 9. With p_overtime the winner may go past 10.
-- Ties are never allowed.
--
-- Ranking: wins, then cup difference, then head-to-head (two-way ties only),
-- then cups for. Teams still level share a rank and are flagged `tied`, which
-- the UI shows as "needs admin decision".
--
-- All writers take advisory lock 7270002 so two admins can't interleave.

-- Standings ----------------------------------------------------------------
create or replace function public.beer_pong_standings()
returns table (
  team_id      smallint,
  played       int,
  wins         int,
  losses       int,
  cups_for     int,
  cups_against int,
  cup_diff     int,
  rank         int,
  tied         boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with done as (
    select * from public.matches
    where stage = 'group' and status = 'done' and score_a is not null and score_b is not null
  ),
  per_team as (
    select team_a as team, score_a as cf, score_b as ca, (score_a > score_b)::int as w from done
    union all
    select team_b, score_b, score_a, (score_b > score_a)::int from done
  ),
  base as (
    select t.id, t.sort_order,
           count(p.team)::int as played,
           coalesce(sum(p.w), 0)::int as wins,
           coalesce(sum(p.cf), 0)::int as cf,
           coalesce(sum(p.ca), 0)::int as ca
    from public.teams t
    left join per_team p on p.team = t.id
    group by t.id, t.sort_order
  ),
  grouped as (
    select b.*, b.cf - b.ca as diff,
           count(*) over (partition by b.wins, b.cf - b.ca) as level_size
    from base b
  ),
  with_h2h as (
    select g.*,
      -- Head-to-head only breaks a tie between exactly two teams.
      case when g.level_size = 2 then (
        select case when (d.team_a = g.id and d.score_a > d.score_b)
                      or (d.team_b = g.id and d.score_b > d.score_a) then 1 else 0 end
        from done d
        join grouped o on o.id <> g.id and o.wins = g.wins and o.diff = g.diff
        where (d.team_a = g.id and d.team_b = o.id) or (d.team_b = g.id and d.team_a = o.id)
        limit 1
      ) end as h2h
    from grouped g
  ),
  ranked as (
    select w.*,
           rank() over (order by w.wins desc, w.diff desc, coalesce(w.h2h, 0) desc, w.cf desc)::int as rnk
    from with_h2h w
  )
  select r.id, r.played, r.wins, r.played - r.wins, r.cf, r.ca, r.diff, r.rnk,
         count(*) over (partition by r.rnk) > 1
  from ranked r
  order by r.rnk, r.sort_order;
$$;

revoke all on function public.beer_pong_standings() from public;
grant execute on function public.beer_pong_standings() to anon, authenticated;

-- Schedule (circle method) ---------------------------------------------------
create or replace function public.generate_group_schedule(p_pin text, p_force boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slots smallint[];
  v_n     int;
  v_round int;
  v_i     int;
  v_a     smallint;
  v_b     smallint;
  v_table smallint;
  v_count int := 0;
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270002);

  if exists (select 1 from public.matches) then
    if not p_force then
      raise exception 'A schedule already exists. Use force to replace it (this deletes all results).'
        using errcode = '22023', hint = 'schedule_exists';
    end if;
    delete from public.matches;
  end if;

  select array_agg(id order by sort_order, id) into v_slots from public.teams;
  if v_slots is null or cardinality(v_slots) < 2 then
    raise exception 'Need at least two teams' using errcode = '22023';
  end if;
  -- Odd number of teams: add a "bye" slot (0) so everyone sits out once.
  if cardinality(v_slots) % 2 = 1 then
    v_slots := v_slots || 0::smallint;
  end if;
  v_n := cardinality(v_slots);

  for v_round in 1 .. v_n - 1 loop
    v_table := 1;
    for v_i in 1 .. v_n / 2 loop
      v_a := v_slots[v_i];
      v_b := v_slots[v_n + 1 - v_i];
      if v_a <> 0 and v_b <> 0 then
        -- Alternate sides each round so nobody is always "Team A".
        if v_round % 2 = 0 then
          insert into public.matches (stage, round, table_no, team_a, team_b, status)
          values ('group', v_round, v_table, v_b, v_a, 'scheduled');
        else
          insert into public.matches (stage, round, table_no, team_a, team_b, status)
          values ('group', v_round, v_table, v_a, v_b, 'scheduled');
        end if;
        v_table := v_table + 1;
        v_count := v_count + 1;
      end if;
    end loop;
    -- Rotate everything except the first slot.
    v_slots := array[v_slots[1]] || v_slots[v_n] || v_slots[2 : v_n - 1];
  end loop;

  return v_count;
end;
$$;

-- Match status ---------------------------------------------------------------
create or replace function public.set_match_status(p_pin text, p_match_id uuid, p_status text)
returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.matches%rowtype;
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270002);

  if p_status not in ('scheduled', 'live', 'done') then
    raise exception 'Status must be scheduled, live or done' using errcode = '22023';
  end if;
  select * into v_row from public.matches where id = p_match_id;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  if p_status = 'done' and (v_row.score_a is null or v_row.score_b is null) then
    raise exception 'Enter the score to finish a match' using errcode = '22023';
  end if;

  update public.matches set status = p_status where id = p_match_id returning * into v_row;
  return v_row;
end;
$$;

-- Results ------------------------------------------------------------------
-- Also used to correct a mistaken score (the match stays/becomes done).
create or replace function public.record_result(
  p_pin text, p_match_id uuid, p_score_a integer, p_score_b integer, p_overtime boolean default false
)
returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.matches%rowtype;
  v_hi  int := greatest(p_score_a, p_score_b);
  v_lo  int := least(p_score_a, p_score_b);
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270002);

  if p_score_a is null or p_score_b is null or v_lo < 0 then
    raise exception 'Enter both scores (cups made, 0 or more)' using errcode = '22023';
  end if;
  if p_score_a = p_score_b then
    raise exception 'No ties in beer pong: one team must win' using errcode = '22023';
  end if;
  if not p_overtime and v_hi <> 10 then
    raise exception 'The winner must have exactly 10 cups (tick overtime if the game went past 10)' using errcode = '22023';
  end if;
  if p_overtime and (v_hi < 10 or v_hi > 30) then
    raise exception 'In overtime the winner needs 10 or more cups' using errcode = '22023';
  end if;

  select * into v_row from public.matches where id = p_match_id;
  if not found then
    raise exception 'Match not found' using errcode = 'P0002';
  end if;
  if v_row.team_a is null or v_row.team_b is null then
    raise exception 'This match has no teams yet' using errcode = '22023';
  end if;

  update public.matches
  set score_a = p_score_a, score_b = p_score_b, status = 'done'
  where id = p_match_id
  returning * into v_row;
  return v_row;
end;
$$;

-- Final ----------------------------------------------------------------------
-- Top 2 of the standings. If the standings can't decide who's in the top 2,
-- the admin must pass p_team_a / p_team_b (chosen from the tied teams).
create or replace function public.generate_final(
  p_pin text, p_force boolean default false, p_team_a integer default null, p_team_b integer default null
)
returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_top      smallint[];
  v_must     smallint[];
  v_a        smallint;
  v_b        smallint;
  v_round    smallint;
  v_row      public.matches%rowtype;
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270002);

  if not exists (select 1 from public.matches where stage = 'group') then
    raise exception 'Generate the group schedule first' using errcode = '22023';
  end if;
  if exists (select 1 from public.matches where stage = 'group' and status <> 'done') then
    raise exception 'All group matches must be finished before the Final' using errcode = '22023', hint = 'group_not_done';
  end if;
  if exists (select 1 from public.matches where stage = 'final') then
    if not p_force then
      raise exception 'The Final already exists. Use force to recreate it.' using errcode = '22023', hint = 'final_exists';
    end if;
    delete from public.matches where stage = 'final';
  end if;

  -- Everyone ranked 1st or 2nd (more than two if there is a tie at the cut).
  select array_agg(s.team_id order by s.rank, s.team_id) into v_top
  from public.beer_pong_standings() s where s.rank <= 2;

  if cardinality(v_top) = 2 and p_team_a is null and p_team_b is null then
    v_a := v_top[1];
    v_b := v_top[2];
  else
    if p_team_a is null or p_team_b is null then
      raise exception 'Standings are tied for a Final spot: choose the two finalists'
        using errcode = '22023', hint = 'needs_decision', detail = array_to_string(v_top, ',');
    end if;
    if p_team_a = p_team_b or not (p_team_a::smallint = any (v_top)) or not (p_team_b::smallint = any (v_top)) then
      raise exception 'Finalists must be two different teams from the top of the standings'
        using errcode = '22023', detail = array_to_string(v_top, ',');
    end if;
    -- A team that is clearly ahead of the tie can't be left out.
    select array_agg(s.team_id) into v_must from public.beer_pong_standings() s
    where s.rank < (select max(x.rank) from public.beer_pong_standings() x where x.rank <= 2);
    if v_must is not null and not (v_must <@ array[p_team_a::smallint, p_team_b::smallint]) then
      raise exception 'The team ranked first must be in the Final' using errcode = '22023';
    end if;
    v_a := p_team_a;
    v_b := p_team_b;
  end if;

  select coalesce(max(round), 0) + 1 into v_round from public.matches where stage = 'group';
  insert into public.matches (stage, round, table_no, team_a, team_b, status)
  values ('final', v_round, 1, v_a, v_b, 'scheduled')
  returning * into v_row;
  return v_row;
end;
$$;

-- Grants ---------------------------------------------------------------------
revoke all on function public.generate_group_schedule(text, boolean)                      from public, anon, authenticated;
revoke all on function public.set_match_status(text, uuid, text)                          from public, anon, authenticated;
revoke all on function public.record_result(text, uuid, integer, integer, boolean)      from public, anon, authenticated;
revoke all on function public.generate_final(text, boolean, integer, integer)           from public, anon, authenticated;

grant execute on function public.generate_group_schedule(text, boolean)                   to anon, authenticated;
grant execute on function public.set_match_status(text, uuid, text)                       to anon, authenticated;
grant execute on function public.record_result(text, uuid, integer, integer, boolean)   to anon, authenticated;
grant execute on function public.generate_final(text, boolean, integer, integer)        to anon, authenticated;
