-- 0003_admin_pin.sql
-- Admin PIN check, done server-side against a bcrypt hash in settings.
-- The PIN itself is never stored. Set it with the snippet in README.md.

-- verify_admin_pin: callable by the public (the admin login screen uses it).
create or replace function public.verify_admin_pin(pin text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored_hash text;
begin
  if pin is null or char_length(pin) = 0 or char_length(pin) > 128 then
    return false;
  end if;

  select s.value into stored_hash
  from public.settings s
  where s.key = 'admin_pin_hash';

  if stored_hash is null then
    return false; -- no PIN configured yet: nobody is admin
  end if;

  return extensions.crypt(pin, stored_hash) = stored_hash;
end;
$$;

-- require_admin: raises if the PIN is wrong. Every privileged SECURITY DEFINER
-- function in later phases starts with:  perform public.require_admin(pin);
create or replace function public.require_admin(pin text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.verify_admin_pin(pin) then
    -- 28P01 = invalid_password; PostgREST returns HTTP 403 for it.
    raise exception 'Invalid admin PIN' using errcode = '28P01';
  end if;
end;
$$;

-- Supabase grants EXECUTE on new public functions to anon/authenticated by
-- default. Lock both down, then open only what the browser needs.
revoke all on function public.verify_admin_pin(text) from public, anon, authenticated;
revoke all on function public.require_admin(text)    from public, anon, authenticated;

grant execute on function public.verify_admin_pin(text) to anon, authenticated;
-- require_admin is internal only: called from other SECURITY DEFINER functions.
