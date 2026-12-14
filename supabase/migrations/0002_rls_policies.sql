-- 0002_rls_policies.sql
-- Security model: the public (anon key) can READ. All privileged writes go
-- through SECURITY DEFINER functions that check the admin PIN (0003+).
-- The only direct public write is inserting a photo row with a sane path.

alter table public.teams     enable row level security;
alter table public.attendees enable row level security;
alter table public.matches   enable row level security;
alter table public.photos    enable row level security;
alter table public.settings  enable row level security;

-- Belt and braces: Supabase grants full table privileges to the API roles by
-- default and relies on RLS alone. Remove write privileges too, so a future
-- permissive policy can't accidentally open writes.
revoke insert, update, delete, truncate on public.teams, public.attendees, public.matches, public.photos
  from anon, authenticated;
revoke all on public.settings from anon, authenticated;

-- Photos: anon may insert ONLY these columns. id, hidden and created_at always
-- take their defaults, so a guest can't post a pre-hidden or back-dated row.
grant insert (path, thumb_path, uploader_name) on public.photos to anon, authenticated;

-- Read policies -----------------------------------------------------------
create policy "Public can read teams"
  on public.teams for select to anon, authenticated using (true);

create policy "Public can read attendees"
  on public.attendees for select to anon, authenticated using (true);

create policy "Public can read matches"
  on public.matches for select to anon, authenticated using (true);

create policy "Public can read visible photos"
  on public.photos for select to anon, authenticated using (hidden = false);

-- settings: RLS on, no policies => no public access at all.

-- Photo insert policy -----------------------------------------------------
-- Paths must look like  full/<uuid>.<ext>  and  thumbs/<same uuid>.<ext>,
-- and both objects must already exist in the party-photos bucket.
create policy "Public can add photos with sane paths"
  on public.photos for insert to anon, authenticated
  with check (
    hidden = false
    and path       ~ '^full/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
    and thumb_path ~ '^thumbs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
    and split_part(split_part(path, '/', 2), '.', 1) = split_part(split_part(thumb_path, '/', 2), '.', 1)
    and (uploader_name is null or uploader_name = btrim(uploader_name))
    and exists (select 1 from storage.objects o where o.bucket_id = 'party-photos' and o.name = path)
    and exists (select 1 from storage.objects o where o.bucket_id = 'party-photos' and o.name = thumb_path)
  );
