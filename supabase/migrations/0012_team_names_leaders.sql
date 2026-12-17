-- 0012_team_names_leaders.sql
-- Phase 6A: teams have names the admin can edit, and leaders are chosen on
-- the day. Everyone (the old leaders too) is randomised onto teams at the
-- door; each team then picks a leader and the admin records it.
--
-- The leader is now the team member with attendees.is_leader = true (at most
-- one per team). teams.leader is kept only so old rows stay valid; it is no
-- longer read or written. Safe to re-run.

-- Leaders --------------------------------------------------------------------
alter table public.teams alter column leader drop not null;

-- The pre-set leaders become ordinary guests who get randomised like everyone.
update public.attendees
set is_leader = false, team_id = null, checked_in_at = null
where is_leader and team_id is not null
  and exists (select 1 from public.teams t where t.id = attendees.team_id and lower(t.leader) = lower(attendees.name));
update public.teams set leader = null where leader is not null;

-- A leader must be on a team, and a team has at most one leader.
alter table public.attendees drop constraint if exists attendees_leader_has_team;
alter table public.attendees add constraint attendees_leader_has_team check (not is_leader or team_id is not null);
create unique index if not exists attendees_one_leader_per_team on public.attendees (team_id) where is_leader;

-- Team names are unique (case-insensitive) so the scoreboard is unambiguous.
create unique index if not exists teams_name_lower_key on public.teams (lower(name));

-- Renames reach every open screen at once.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'teams'
     ) then
    alter publication supabase_realtime add table public.teams;
  end if;
end;
$$;

-- admin_rename_team -------------------------------------------------------------
create or replace function public.admin_rename_team(p_pin text, p_team_id smallint, p_name text)
returns public.teams
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_row  public.teams%rowtype;
begin
  perform public.require_admin(p_pin);
  if octet_length(p_name) > 1000 then
    raise exception 'That name is far too long' using errcode = '22023';
  end if;
  v_name := public.clean_name(p_name);
  if v_name is null or char_length(v_name) > 40 then
    raise exception 'Team names are 1 to 40 characters' using errcode = '22023';
  end if;
  if exists (select 1 from public.teams where lower(name) = lower(v_name) and id <> p_team_id) then
    raise exception 'Another team already has that name' using errcode = '23505', hint = 'duplicate_name';
  end if;

  update public.teams set name = v_name where id = p_team_id returning * into v_row;
  if not found then
    raise exception 'Team not found' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

-- admin_set_leader --------------------------------------------------------------
-- p_attendee_id null clears the team's leader. The person must be on the team.
create or replace function public.admin_set_leader(p_pin text, p_team_id smallint, p_attendee_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270001);

  if not exists (select 1 from public.teams where id = p_team_id) then
    raise exception 'Team not found' using errcode = 'P0002';
  end if;
  if p_attendee_id is not null
     and not exists (select 1 from public.attendees where id = p_attendee_id and team_id = p_team_id) then
    raise exception 'The leader must be on that team' using errcode = '22023';
  end if;

  update public.attendees set is_leader = false where team_id = p_team_id and is_leader;
  if p_attendee_id is not null then
    update public.attendees set is_leader = true where id = p_attendee_id;
  end if;
  return true;
end;
$$;

-- admin_reassign: anyone can move; a moved leader stops being leader ----------------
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

  update public.attendees
  set team_id = p_team_id,
      checked_in_at = coalesce(checked_in_at, now()),
      is_leader = is_leader and coalesce(team_id = p_team_id, false)
  where id = p_attendee_id
  returning * into v_row;
  if not found then
    raise exception 'Attendee not found' using errcode = 'P0002';
  end if;

  return v_row;
end;
$$;

-- admin_unassign ------------------------------------------------------------------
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

  update public.attendees
  set team_id = null, checked_in_at = null, is_leader = false
  where id = p_attendee_id
  returning * into v_row;
  if not found then
    raise exception 'Attendee not found' using errcode = 'P0002';
  end if;

  return v_row;
end;
$$;

-- admin_reset_teams: everyone back to "no team", leaders cleared --------------------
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
  set team_id = null, checked_in_at = null, is_leader = false
  where team_id is not null or checked_in_at is not null or is_leader;
  get diagnostics v_count = row_count;

  return v_count;
end;
$$;

-- admin_remove_attendee: leaders can be removed like anyone -------------------------
create or replace function public.admin_remove_attendee(p_pin text, p_attendee_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  perform pg_advisory_xact_lock(7270001);

  delete from public.attendees where id = p_attendee_id;
  return found;
end;
$$;

-- admin_reset_event: keeps the teams (and their names) and the PIN; removes ALL
-- guests, so roster.csv must list everyone. Redefined again in 0014.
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

  delete from public.attendees;
  get diagnostics v_people = row_count;

  insert into public.settings (key, value)
  values ('photo_purge_until', (now() + interval '15 minutes')::text)
  on conflict (key) do update set value = excluded.value;

  return json_build_object('matches', v_matches, 'photos', v_photos, 'attendees', v_people);
end;
$$;

-- Grants ------------------------------------------------------------------------
revoke all on function public.admin_rename_team(text, smallint, text) from public, anon, authenticated;
revoke all on function public.admin_set_leader(text, smallint, uuid)  from public, anon, authenticated;
grant execute on function public.admin_rename_team(text, smallint, text) to anon, authenticated;
grant execute on function public.admin_set_leader(text, smallint, uuid)  to anon, authenticated;
