-- 0013_outfit_vote.sql
-- Phase 6B: Best outfit vote, Men and Women.
--
-- * The admin tags each guest 'men' or 'women'; each category only lists that group.
-- * A guest picks their own name and votes once per category (themself too, if
--   they like). Voting again replaces their vote.
-- * Votes are PRIVATE: no table access for the public. The admin sees tallies and
--   who voted for whom (PIN); everyone else only sees the winners after Reveal.
-- * Status lives in settings.vote_status: closed (default) | open | revealed.
-- Safe to re-run.

alter table public.attendees add column if not exists gender text;
alter table public.attendees drop constraint if exists attendees_gender_check;
alter table public.attendees add constraint attendees_gender_check check (gender is null or gender in ('men', 'women'));

create table if not exists public.votes (
  id          uuid        primary key default gen_random_uuid(),
  category    text        not null check (category in ('men', 'women')),
  voter_id    uuid        not null references public.attendees (id) on delete cascade,
  nominee_id  uuid        not null references public.attendees (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (category, voter_id)
);
create index if not exists votes_nominee_idx on public.votes (nominee_id);

alter table public.votes enable row level security;
revoke all on public.votes from anon, authenticated;

-- Current status, 'closed' when never set.
create or replace function public.vote_status()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value from public.settings where key = 'vote_status'), 'closed');
$$;

-- cast_vote (public) ---------------------------------------------------------------
-- Everything is checked here: the browser can't vote while closed, for someone in
-- the wrong category, or for/as someone who hasn't checked in.
create or replace function public.cast_vote(p_voter_id uuid, p_category text, p_nominee_id uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nominee public.attendees%rowtype;
begin
  if public.vote_status() <> 'open' then
    raise exception 'Voting isn''t open right now' using errcode = '22023', hint = 'voting_closed';
  end if;
  if p_category is null or p_category not in ('men', 'women') then
    raise exception 'Unknown category' using errcode = '22023';
  end if;
  if not exists (select 1 from public.attendees where id = p_voter_id and checked_in_at is not null) then
    raise exception 'Pick your own name first (only checked-in guests can vote)' using errcode = '22023', hint = 'unknown_voter';
  end if;

  select * into v_nominee from public.attendees where id = p_nominee_id;
  if not found or v_nominee.checked_in_at is null then
    raise exception 'That person isn''t checked in' using errcode = '22023';
  end if;
  if v_nominee.gender is distinct from p_category then
    raise exception 'That person isn''t in this category' using errcode = '22023';
  end if;

  insert into public.votes (category, voter_id, nominee_id)
  values (p_category, p_voter_id, p_nominee_id)
  on conflict (category, voter_id) do update
  set nominee_id = excluded.nominee_id, updated_at = now();

  return json_build_object('category', p_category, 'nominee_id', p_nominee_id);
end;
$$;

-- vote_public_state (public) -------------------------------------------------------
-- Status and how many people voted. Winners only once revealed (all tied names).
create or replace function public.vote_public_state()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status text := public.vote_status();
  v_winners json := null;
begin
  if v_status = 'revealed' then
    select coalesce(json_object_agg(category, people), '{}'::json) into v_winners
    from (
      select t.category, json_agg(json_build_object('id', t.nominee_id, 'name', a.name, 'votes', t.n) order by a.name) as people
      from (
        select category, nominee_id, count(*)::int as n,
               rank() over (partition by category order by count(*) desc) as r
        from public.votes
        group by category, nominee_id
      ) t
      join public.attendees a on a.id = t.nominee_id
      where t.r = 1
      group by t.category
    ) w;
  end if;

  return json_build_object(
    'status', v_status,
    'voters', (select count(distinct voter_id)::int from public.votes),
    'winners', v_winners
  );
end;
$$;

-- admin_set_gender ------------------------------------------------------------------
-- Changing someone's category drops votes they received in the other one.
create or replace function public.admin_set_gender(p_pin text, p_attendee_id uuid, p_gender text)
returns public.attendees
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.attendees%rowtype;
begin
  perform public.require_admin(p_pin);
  if p_gender is not null and p_gender not in ('men', 'women') then
    raise exception 'Use men, women or nothing' using errcode = '22023';
  end if;

  update public.attendees set gender = p_gender where id = p_attendee_id returning * into v_row;
  if not found then
    raise exception 'Attendee not found' using errcode = 'P0002';
  end if;
  delete from public.votes where nominee_id = p_attendee_id and category is distinct from p_gender;
  return v_row;
end;
$$;

-- admin_set_vote_status -------------------------------------------------------------
create or replace function public.admin_set_vote_status(p_pin text, p_status text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  if p_status is null or p_status not in ('closed', 'open', 'revealed') then
    raise exception 'Status must be closed, open or revealed' using errcode = '22023';
  end if;
  insert into public.settings (key, value) values ('vote_status', p_status)
  on conflict (key) do update set value = excluded.value;
  return p_status;
end;
$$;

-- admin_vote_results ----------------------------------------------------------------
-- Tallies per nominee and every vote (voter -> nominee).
create or replace function public.admin_vote_results(p_pin text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  return json_build_object(
    'status', public.vote_status(),
    'tallies', coalesce((
      select json_agg(json_build_object('category', v.category, 'nominee_id', v.nominee_id, 'name', a.name, 'votes', v.n)
                      order by v.category, v.n desc, a.name)
      from (select category, nominee_id, count(*)::int as n from public.votes group by category, nominee_id) v
      join public.attendees a on a.id = v.nominee_id
    ), '[]'::json),
    'votes', coalesce((
      select json_agg(json_build_object(
               'id', v.id, 'category', v.category,
               'voter_id', v.voter_id, 'voter', voter.name,
               'nominee_id', v.nominee_id, 'nominee', nominee.name,
               'updated_at', v.updated_at)
             order by v.updated_at desc)
      from public.votes v
      join public.attendees voter on voter.id = v.voter_id
      join public.attendees nominee on nominee.id = v.nominee_id
    ), '[]'::json)
  );
end;
$$;

-- admin_delete_vote -----------------------------------------------------------------
create or replace function public.admin_delete_vote(p_pin text, p_vote_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  delete from public.votes where id = p_vote_id;
  return found;
end;
$$;

-- Grants ------------------------------------------------------------------------------
revoke all on function public.vote_status()                             from public, anon, authenticated;
revoke all on function public.cast_vote(uuid, text, uuid)               from public, anon, authenticated;
revoke all on function public.vote_public_state()                       from public, anon, authenticated;
revoke all on function public.admin_set_gender(text, uuid, text)        from public, anon, authenticated;
revoke all on function public.admin_set_vote_status(text, text)         from public, anon, authenticated;
revoke all on function public.admin_vote_results(text)                  from public, anon, authenticated;
revoke all on function public.admin_delete_vote(text, uuid)             from public, anon, authenticated;

grant execute on function public.cast_vote(uuid, text, uuid)            to anon, authenticated;
grant execute on function public.vote_public_state()                    to anon, authenticated;
grant execute on function public.admin_set_gender(text, uuid, text)     to anon, authenticated;
grant execute on function public.admin_set_vote_status(text, text)      to anon, authenticated;
grant execute on function public.admin_vote_results(text)               to anon, authenticated;
grant execute on function public.admin_delete_vote(text, uuid)          to anon, authenticated;
