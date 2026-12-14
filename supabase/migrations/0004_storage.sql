-- 0004_storage.sql
-- Public bucket for party photos. 5 MB cap, images only.
-- Guests can read and upload; nobody can update or delete through the API
-- (there are no UPDATE/DELETE policies). Uploads must use upsert: false.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'party-photos',
  'party-photos',
  true,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "party-photos: public read" on storage.objects;
create policy "party-photos: public read"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'party-photos');

-- Object names must be full/<uuid>.<ext> or thumbs/<uuid>.<ext>, which keeps
-- the bucket tidy and matches the photos table insert policy (0002).
drop policy if exists "party-photos: public upload" on storage.objects;
create policy "party-photos: public upload"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'party-photos'
    and name ~ '^(full|thumbs)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  );
