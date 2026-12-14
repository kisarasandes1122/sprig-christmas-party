-- 0010_hardening.sql
-- Phase 5: abuse limits and the event reset.
--
-- * clean_name(): strips HTML tags, control and zero-width characters and
--   extra spaces from names typed by guests. React already escapes text, so
--   this is defence in depth (CSV exports, spreadsheets, future code).
-- * Names can no longer contain < or > or control characters (new rows).
-- * Oversized arguments are rejected before any work is done.
-- * admin_reset_event(): wipes test data (keeps teams, leaders and the PIN)
--   and opens a short "purge window" in which the photo files that no longer
--   belong to any photo can be deleted through the Storage API.

-- clean_name --------------------------------------------------------------------
create or replace function public.clean_name(p text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(
    btrim(regexp_replace(
      regexp_replace(
        regexp_replace(coalesce(p, ''), '<[^>]*>?', ' ', 'g'),             -- tags (and an unclosed one)
        '[<>[:cntrl:]' || chr(8203) || chr(8204) || chr(8205) || chr(8288) || chr(65279) || ']', ' ', 'g'
      ),
      '\s+', ' ', 'g'
    )),
    ''
  )
$$;

revoke all on function public.clean_name(text) from public, anon, authenticated;

-- Names: no markup or control characters from now on -------------------------------
-- NOT VALID: enforced for every new or changed row without failing on old ones.
alter table public.attendees drop constraint if exists attendees_name_plain;
alter table public.attendees add constraint attendees_name_plain
  check (name !~ '[<>[:cntrl:]]') not valid;

alter table public.photos drop constraint if exists photos_uploader_name_plain;
alter table public.photos add constraint photos_uploader_name_plain
  check (uploader_name is null or uploader_name !~ '[<>[:cntrl:]]') not valid;

-- Guests type their own name on upload (direct insert, no function): clean it
-- before the insert policy and constraints look at it.
create or replace function public.photos_clean_uploader()
returns trigger
language plpgsql
security definer -- runs for anon inserts; clean_name isn't public
set search_path = ''
as $$
begin
  new.uploader_name := left(public.clean_name(left(new.uploader_name, 200)), 40);
  return new;
end;
$$;

drop trigger if exists photos_clean_uploader on public.photos;
create trigger photos_clean_uploader
  before insert or update of uploader_name on public.photos
  for each row execute function public.photos_clean_uploader();

-- add_walkin: same behaviour, cleaned name, size guard ---------------------------------
create or replace function public.add_walkin(p_pin text, p_name text)
returns public.attendees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_row  public.attendees%rowtype;
begin
  perform public.require_admin(p_pin);

  if octet_length(p_name) > 1000 then
    raise exception 'That name is far too long' using errcode = '22023';
  end if;
  v_name := public.clean_name(p_name);

  if v_name is null or char_length(v_name) > 60 then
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

-- admin_import_attendees: cleaned names, size guard -----------------------------------
create or replace function public.admin_import_attendees(pin text, names text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  perform public.require_admin(pin);

  if names is null or cardinality(names) = 0 then
    return 0;
  end if;
  if cardinality(names) > 500 then
    raise exception 'Too many names in one import (max 500)' using errcode = '22023';
  end if;

  with cleaned as (
    -- clean, drop blanks/too-long, de-dupe within the list
    select distinct on (lower(n)) n
    from (
      select public.clean_name(left(raw, 1000)) as n
      from unnest(names) as raw
    ) s
    where n is not null and char_length(n) <= 60
  ),
  ins as (
    insert into public.attendees (name)
    select n from cleaned
    on conflict ((lower(name))) do nothing
    returning 1
  )
  select count(*) into inserted_count from ins;

  return inserted_count;
end;
$$;

-- Event reset ---------------------------------------------------------------------------
-- Settings key 'photo_purge_until' holds the end of the purge window.

-- True while the admin's purge window is open. Used by the storage policy below,
-- so the public role must be able to run it; it only ever returns a boolean.
create or replace function public.photo_purge_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select value::timestamptz > now() from public.settings where key = 'photo_purge_until'),
    false
  )
$$;

-- True if a photo row (hidden or not) still uses this object. SECURITY DEFINER
-- because the public can't see hidden photos, which must stay protected too.
create or replace function public.photo_object_in_use(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.photos p where p.path = p_name or p.thumb_path = p_name)
$$;

-- Deleting a photo FILE is only possible while the admin's purge window is open,
-- and only for files no photo uses any more (orphans). Live photos can never be
-- deleted through the API, window or not.
drop policy if exists "party-photos: purge orphans" on storage.objects;
create policy "party-photos: purge orphans"
  on storage.objects for delete to anon, authenticated
  using (
    bucket_id = 'party-photos'
    and public.photo_purge_open()
    and not public.photo_object_in_use(name)
  );

-- admin_reset_event: wipe everything that isn't set-up. Needs the PIN AND the
-- exact phrase, so it can't be triggered by a stray click or a replayed call
-- to another function. Keeps: teams, leaders (back on their own team), the PIN.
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
  perform pg_advisory_xact_lock(7270001); -- same lock as team assignment

  delete from public.matches;
  get diagnostics v_matches = row_count;

  delete from public.photos;
  get diagnostics v_photos = row_count;

  delete from public.attendees where not is_leader;
  get diagnostics v_people = row_count;

  update public.attendees a
  set team_id = t.id, checked_in_at = null, is_walkin = false
  from public.teams t
  where a.is_leader and lower(a.name) = lower(t.leader);

  insert into public.settings (key, value)
  values ('photo_purge_until', (now() + interval '15 minutes')::text)
  on conflict (key) do update set value = excluded.value;

  return json_build_object('matches', v_matches, 'photos', v_photos, 'attendees', v_people);
end;
$$;

-- Lists object names in the bucket (for the purge and for orphan checks).
create or replace function public.admin_list_storage_objects(p_pin text, p_after text default '', p_limit integer default 1000)
returns table (name text, bytes bigint, in_use boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  return query
    select o.name, coalesce((o.metadata->>'size')::bigint, 0), public.photo_object_in_use(o.name)
    from storage.objects o
    where o.bucket_id = 'party-photos' and o.name > coalesce(p_after, '')
    order by o.name
    limit least(greatest(coalesce(p_limit, 1000), 1), 1000);
end;
$$;

-- Closes the purge window early (the reset script calls it when done).
create or replace function public.admin_end_photo_purge(p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  delete from public.settings where key = 'photo_purge_until';
end;
$$;

-- Grants ----------------------------------------------------------------------------------
revoke all on function public.photos_clean_uploader()                          from public, anon, authenticated;
revoke all on function public.photo_purge_open()                               from public, anon, authenticated;
revoke all on function public.photo_object_in_use(text)                        from public, anon, authenticated;
revoke all on function public.admin_reset_event(text, text)                    from public, anon, authenticated;
revoke all on function public.admin_list_storage_objects(text, text, integer)  from public, anon, authenticated;
revoke all on function public.admin_end_photo_purge(text)                      from public, anon, authenticated;

-- Needed by the storage delete policy, which runs as the caller.
grant execute on function public.photo_purge_open()                            to anon, authenticated;
grant execute on function public.photo_object_in_use(text)                     to anon, authenticated;
grant execute on function public.admin_reset_event(text, text)                 to anon, authenticated;
grant execute on function public.admin_list_storage_objects(text, text, integer) to anon, authenticated;
grant execute on function public.admin_end_photo_purge(text)                   to anon, authenticated;
