-- 0001_schema.sql
-- Core tables for the party site. Security (RLS, grants) lives in 0002.

create extension if not exists pgcrypto with schema extensions;

-- Teams -------------------------------------------------------------------
create table public.teams (
  id          smallint primary key,
  name        text     not null check (char_length(name) between 1 and 40),
  leader      text     not null check (char_length(leader) between 1 and 60),
  color       text     not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order  smallint not null default 0
);

-- Attendees ---------------------------------------------------------------
create table public.attendees (
  id             uuid        primary key default gen_random_uuid(),
  name           text        not null check (name = btrim(name) and char_length(name) between 1 and 60),
  team_id        smallint    null references public.teams (id) on delete set null,
  is_leader      boolean     not null default false,
  is_walkin      boolean     not null default false,
  checked_in_at  timestamptz null,
  created_at     timestamptz not null default now()
);

-- One person per name, case-insensitive ("Kaush" = "kaush").
create unique index attendees_name_lower_key on public.attendees (lower(name));
create index attendees_team_id_idx on public.attendees (team_id);

-- Beer pong matches -------------------------------------------------------
create table public.matches (
  id        uuid     primary key default gen_random_uuid(),
  stage     text     not null check (stage in ('group', 'final')),
  round     smallint not null default 1 check (round >= 1),
  table_no  smallint null check (table_no >= 1),
  team_a    smallint null references public.teams (id),
  team_b    smallint null references public.teams (id),
  score_a   smallint null check (score_a >= 0),
  score_b   smallint null check (score_b >= 0),
  status    text     not null default 'scheduled' check (status in ('scheduled', 'live', 'done')),
  constraint matches_distinct_teams check (team_a is null or team_b is null or team_a <> team_b)
);

create index matches_team_a_idx on public.matches (team_a);
create index matches_team_b_idx on public.matches (team_b);

-- Photos ------------------------------------------------------------------
-- path / thumb_path are object names inside the "party-photos" storage bucket.
create table public.photos (
  id             uuid        primary key default gen_random_uuid(),
  path           text        not null unique,
  thumb_path     text        not null unique,
  uploader_name  text        null check (uploader_name is null or char_length(uploader_name) between 1 and 40),
  hidden         boolean     not null default false,
  created_at     timestamptz not null default now()
);

create index photos_visible_created_idx on public.photos (created_at desc) where not hidden;

-- Settings ----------------------------------------------------------------
-- Key/value store: admin_pin_hash (bcrypt) and kiosk state. Never readable by the public.
create table public.settings (
  key    text primary key,
  value  text not null
);
