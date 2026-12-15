-- 0011_explicit_read_grants.sql
-- Newer Supabase projects no longer give the API roles (anon, authenticated)
-- privileges on new tables automatically. Without these grants the site gets
-- "permission denied for table attendees" (and matches, photos...).
--
-- Grant READ access explicitly. Row Level Security still decides which rows
-- are visible (hidden photos stay hidden). Writes stay revoked (0002) and go
-- through the PIN-checked functions; settings (the PIN hash) stays private.
-- Safe to re-run.

grant usage on schema public to anon, authenticated;

grant select on public.teams, public.attendees, public.matches, public.photos to anon, authenticated;

-- security_invoker view over attendees/teams (0007): callers need SELECT on it too.
grant select on public.team_counts to anon, authenticated;
