-- 0006_admin_import_attendees.sql
-- Bulk-add attendees from a roster (used by scripts/seed-roster.ts).
-- PIN-protected; skips blanks and duplicates (case-insensitive).
-- Returns the number of new attendees inserted.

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
    -- trim, collapse inner whitespace, drop blanks/too-long, de-dupe within the list
    select distinct on (lower(n)) n
    from (
      select regexp_replace(btrim(raw), '\s+', ' ', 'g') as n
      from unnest(names) as raw
    ) s
    where char_length(n) between 1 and 60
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

revoke all on function public.admin_import_attendees(text, text[]) from public, anon, authenticated;
grant execute on function public.admin_import_attendees(text, text[]) to anon, authenticated;
