-- 0015: deletes that work with Supabase's safe-update guard.
--
-- On Supabase, statements reached through the API refuse a DELETE without a
-- WHERE clause ("DELETE requires a WHERE clause"). Regenerating the beer pong
-- schedule and the full event reset both used one. Same functions, same
-- behaviour, with `where true`.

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
    delete from public.matches where true;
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

  delete from public.matches where true;
  get diagnostics v_matches = row_count;

  delete from public.photos where true;
  get diagnostics v_photos = row_count;

  delete from public.votes where true;
  get diagnostics v_votes = row_count;

  delete from public.team_scores where true;
  get diagnostics v_scores = row_count;

  delete from public.attendees where true;
  get diagnostics v_people = row_count;

  insert into public.settings (key, value) values ('vote_status', 'closed')
  on conflict (key) do update set value = excluded.value;

  insert into public.settings (key, value)
  values ('photo_purge_until', (now() + interval '15 minutes')::text)
  on conflict (key) do update set value = excluded.value;

  return json_build_object('matches', v_matches, 'photos', v_photos, 'attendees', v_people, 'votes', v_votes, 'scores', v_scores);
end;
$$;
