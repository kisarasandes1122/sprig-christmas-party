-- 0009_photo_dump.sql
-- Photo Dump (Phase 4B).
--
-- * Browsers resize every photo before upload and always send JPEG:
--     originals/<uuid>.jpg  (max 1600 px)   thumbs/<uuid>.jpg  (max 480 px)
--   The storage and photos policies now only accept exactly those names.
-- * width / height of the full image let the gallery reserve the right
--   space before an image loads (no layout shift).
-- * Admin (PIN-checked) functions: list every photo incl. hidden ones,
--   hide / unhide, and storage usage for the 1 GB free-plan meter.

-- Columns ------------------------------------------------------------------
alter table public.photos
  add column if not exists width  integer null check (width  between 1 and 10000),
  add column if not exists height integer null check (height between 1 and 10000);

grant insert (path, thumb_path, uploader_name, width, height) on public.photos to anon, authenticated;

-- Photos insert policy: originals/ + thumbs/ with the same uuid, .jpg ------
drop policy if exists "Public can add photos with sane paths" on public.photos;
create policy "Public can add photos with sane paths"
  on public.photos for insert to anon, authenticated
  with check (
    hidden = false
    and path       ~ '^originals/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and thumb_path ~ '^thumbs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and split_part(split_part(path, '/', 2), '.', 1) = split_part(split_part(thumb_path, '/', 2), '.', 1)
    and (uploader_name is null or uploader_name = btrim(uploader_name))
    and exists (select 1 from storage.objects o where o.bucket_id = 'party-photos' and o.name = path)
    and exists (select 1 from storage.objects o where o.bucket_id = 'party-photos' and o.name = thumb_path)
  );

-- Storage: only originals/<uuid>.jpg and thumbs/<uuid>.jpg, JPEG, 5 MB cap --
update storage.buckets
set allowed_mime_types = array['image/jpeg'], file_size_limit = 5242880
where id = 'party-photos';

drop policy if exists "party-photos: public upload" on storage.objects;
create policy "party-photos: public upload"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'party-photos'
    and name ~ '^(originals|thumbs)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  );

-- Admin: every photo, newest first, hidden ones included ---------------------
create or replace function public.admin_list_photos(p_pin text)
returns setof public.photos
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  return query select * from public.photos order by created_at desc, id desc;
end;
$$;

-- Admin: hide / unhide one photo ----------------------------------------------
create or replace function public.set_photo_hidden(p_pin text, p_photo_id uuid, p_hidden boolean)
returns public.photos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.photos;
begin
  perform public.require_admin(p_pin);
  update public.photos set hidden = p_hidden where id = p_photo_id returning * into v_row;
  if not found then
    raise exception 'Photo not found' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

-- Admin: bytes used in the bucket (against the 1 GB free-plan limit) ------------
create or replace function public.admin_storage_usage(p_pin text)
returns table (objects bigint, bytes bigint, original_bytes bigint, thumb_bytes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin(p_pin);
  return query
    select count(*)::bigint,
           coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint,
           coalesce(sum((o.metadata->>'size')::bigint) filter (where o.name like 'originals/%'), 0)::bigint,
           coalesce(sum((o.metadata->>'size')::bigint) filter (where o.name like 'thumbs/%'), 0)::bigint
    from storage.objects o
    where o.bucket_id = 'party-photos';
end;
$$;

revoke all on function public.admin_list_photos(text)                  from public, anon, authenticated;
revoke all on function public.set_photo_hidden(text, uuid, boolean)     from public, anon, authenticated;
revoke all on function public.admin_storage_usage(text)                from public, anon, authenticated;
grant execute on function public.admin_list_photos(text) to anon, authenticated;
grant execute on function public.set_photo_hidden(text, uuid, boolean) to anon, authenticated;
grant execute on function public.admin_storage_usage(text) to anon, authenticated;
