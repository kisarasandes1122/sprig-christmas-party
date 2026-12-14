-- 0007_team_assignment.sql
-- Balanced team assignment for the entrance kiosk, walk-ins, and admin tools.
--
-- Balance rule: a new person only ever joins a team with the MINIMUM current
-- headcount (leaders included). Starting from 1/1/1/1/1, team sizes therefore
-- never differ by more than 1, whatever the arrival order or final headcount.
-- All writers take the same advisory lock, so concurrent kiosks are serialised.
-- (Admin reassign/unassign can deliberately break balance; the UI warns.)

-- Live headcount per team, for the UI. security_invoker: callers' RLS applies.
create or replace view public.team_counts
with (security_invoker = true) as
select t.id as team_id, count(a.id)::int as member_count
from public.teams t
left join public.attendees a on a.team_id = t.id
group by t.id;

revoke all on public.team_counts from anon, authenticated;
grant select on public.team_counts to anon, authenticated;

-- One lock key shared by every function that changes team membership.
-- 7_270_001 is arbitrary; it just has to be the same everywhere.

-- assign_team ---------------------------------------------------------------
create or replace function public.assign_team(p_pin text, p_attendee_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendee public.attendees%rowtype;
  v_team     public.teams%rowtype;
  v_counts   jsonb;
  v_min      int;
  v_eligible smallint[];
  v_pick     smallint;
begin
  perform public.require_admin(p_pin);

  -- Serialise all assignments (held until this transaction ends).
  perform pg_advisory_xact_lock(7270001);

  select * into v_attendee from public.attendees where id = p_attendee_id;
  if not found then
    raise exception 'Attendee not found' using errcode = 'P0002';
  end if;

  if v_attendee.team_id is not null then
    -- Spinning twice never changes a team. The client reads the existing team
    -- from DETAIL (or re-reads the attendee) and shows it.
    raise exception 'already assigned'
      using errcode = 'P0001', detail = v_attendee.team_id::text, hint = 'already_assigned';
  end if;

  with c as (
    select t.id, t.sort_order, count(a.id)::int as n
    from public.teams t
    left join public.attendees a on a.team_id = t.id
    group by t.id, t.sort_order
  ),
  m as (select min(n) as mn from c)
  select
    jsonb_object_agg(c.id::text, c.n),
    (select mn from m),
    array_agg(c.id order by c.sort_order, c.id) filter (where c.n = (select mn from m))
  into v_counts, v_min, v_eligible
  from c;

  if v_eligible is null or cardinality(v_eligible) = 0 then
    raise exception 'No teams configured' using errcode = 'P0002';
  end if;

  -- Pick the index ONCE. (random() inside the WHERE clause would be
  -- re-evaluated per row and could match zero or several teams.)
  v_pick := v_eligible[1 + floor(random() * cardinality(v_eligible))::int];

  select * into strict v_team from public.teams where id = v_pick;

  update public.attendees
  set team_id = v_team.id, checked_in_at = now()
  where id = p_attendee_id;

  return jsonb_build_object(
    'team', to_jsonb(v_team),
    'attendee_id', p_attendee_id,
    'eligible_team_ids', to_jsonb(v_eligible),
    'counts_before', v_counts,
    'counts', jsonb_set(v_counts, array[v_team.id::text], to_jsonb((v_counts ->> v_team.id::text)::int + 1))
  );
end;
$$;

-- add_walkin ----------------------------------------------------------------
create or replace function public.add_walkin(p_pin text, p_name text)
returns public.attendees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_row  public.attendees%rowtype;
begin
  perform public.require_admin(p_pin);

  if char_length(v_name) not between 1 and 60 then
    raise exception 'Please enter a name (1 to 60 characters)' using errcode = '22023';
  end if;

  if exists (select 1 from public.attendees where lower(name) = lower(v_name)) then
    raise exception 'That name is already on the list' using errcode = '23505', hint = 'duplicate_name';
  end if;

  insert into public.attendees (name, is_walkin)
  values (v_name, true)
  returning * into v_row;

  return v_row;
end;
$$;

-- admin_reassign --------------------------------------------------------------
create or replace function public.admin_reassign(p_pin text, p_attendee_id uuid, p_team_id smallint)
returns public.attendees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.attendees%rowtype;
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270001);

  if not exists (select 1 from public.teams where id = p_team_id) then
    raise exception 'Team not found' using errcode = 'P0002';
  end if;

  select * into v_row from public.attendees where id = p_attendee_id;
  if not found then
    raise exception 'Attendee not found' using errcode = 'P0002';
  end if;
  if v_row.is_leader then
    raise exception 'Leaders stay with their own team' using errcode = '22023';
  end if;

  update public.attendees
  set team_id = p_team_id, checked_in_at = coalesce(checked_in_at, now())
  where id = p_attendee_id
  returning * into v_row;

  return v_row;
end;
$$;

-- admin_unassign --------------------------------------------------------------
create or replace function public.admin_unassign(p_pin text, p_attendee_id uuid)
returns public.attendees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.attendees%rowtype;
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270001);

  select * into v_row from public.attendees where id = p_attendee_id;
  if not found then
    raise exception 'Attendee not found' using errcode = 'P0002';
  end if;
  if v_row.is_leader then
    raise exception 'Leaders stay with their own team' using errcode = '22023';
  end if;

  update public.attendees
  set team_id = null, checked_in_at = null
  where id = p_attendee_id
  returning * into v_row;

  return v_row;
end;
$$;

-- admin_reset_teams -------------------------------------------------------------
-- Clears every non-leader assignment and check-in. Leaders are (re)attached to
-- their own team. Returns the number of people un-assigned.
create or replace function public.admin_reset_teams(p_pin text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270001);

  update public.attendees
  set team_id = null, checked_in_at = null
  where not is_leader and (team_id is not null or checked_in_at is not null);
  get diagnostics v_count = row_count;

  update public.attendees a
  set team_id = t.id
  from public.teams t
  where a.is_leader and lower(a.name) = lower(t.leader) and a.team_id is distinct from t.id;

  return v_count;
end;
$$;

-- admin_remove_attendee -----------------------------------------------------------
create or replace function public.admin_remove_attendee(p_pin text, p_attendee_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270001);

  if exists (select 1 from public.attendees where id = p_attendee_id and is_leader) then
    raise exception 'Leaders can''t be removed' using errcode = '22023';
  end if;

  delete from public.attendees where id = p_attendee_id;
  return found;
end;
$$;

-- Grants ----------------------------------------------------------------------
revoke all on function public.assign_team(text, uuid)                  from public, anon, authenticated;
revoke all on function public.add_walkin(text, text)                   from public, anon, authenticated;
revoke all on function public.admin_reassign(text, uuid, smallint)     from public, anon, authenticated;
revoke all on function public.admin_unassign(text, uuid)               from public, anon, authenticated;
revoke all on function public.admin_reset_teams(text)                  from public, anon, authenticated;
revoke all on function public.admin_remove_attendee(text, uuid)        from public, anon, authenticated;

grant execute on function public.assign_team(text, uuid)               to anon, authenticated;
grant execute on function public.add_walkin(text, text)                to anon, authenticated;
grant execute on function public.admin_reassign(text, uuid, smallint)  to anon, authenticated;
grant execute on function public.admin_unassign(text, uuid)            to anon, authenticated;
grant execute on function public.admin_reset_teams(text)               to anon, authenticated;
grant execute on function public.admin_remove_attendee(text, uuid)     to anon, authenticated;
