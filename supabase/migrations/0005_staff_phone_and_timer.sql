-- ============================================================================
--  0005_staff_phone_and_timer.sql
--    1. Add phone column to staff_profiles.
--    2. Require/store phone in admin_create_staff_user and return it in admin_list_staff.
--    3. Allow participants to read the assigned/delivering volunteer's name & phone
--       for their own orders via RLS.
-- ============================================================================

alter table public.staff_profiles
  add column if not exists phone text;

-- Update admin_create_staff_user to accept and validate mandatory phone number
create or replace function public.admin_create_staff_user(
  p_email    text,
  p_password text,
  p_name     text,
  p_role     text,
  p_phone    text default null
)
returns public.staff_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := gen_random_uuid();
  v_profile public.staff_profiles;
  v_phone   text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0003', message = 'Only admins can create staff accounts.';
  end if;

  p_email := lower(btrim(coalesce(p_email, '')));
  p_name  := btrim(coalesce(p_name, ''));
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using errcode = 'P0004', message = 'Invalid email address.';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception using errcode = 'P0004', message = 'Password must be at least 8 characters.';
  end if;
  if p_name = '' or char_length(p_name) > 80 then
    raise exception using errcode = 'P0004', message = 'Name is required (up to 80 characters).';
  end if;
  if char_length(v_phone) < 10 or char_length(v_phone) > 15 then
    raise exception using errcode = 'P0004', message = 'Valid phone number (10-15 digits) is required.';
  end if;
  if p_role is null or p_role not in ('admin', 'volunteer') then
    raise exception using errcode = 'P0004', message = 'Role must be ''admin'' or ''volunteer''.';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = p_email) then
    raise exception using errcode = 'P0004', message = 'A user with this email already exists.';
  end if;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_user_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_name, 'phone', v_phone),
    now(), now()
  );

  insert into auth.identities (
    id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
  ) values (
    v_user_id, v_user_id, v_user_id::text, 'email',
    jsonb_build_object('sub', v_user_id::text, 'email', p_email, 'email_verified', true),
    now(), now(), now()
  );

  insert into public.staff_profiles (user_id, name, role, phone)
  values (v_user_id, p_name, p_role, v_phone)
  returning * into v_profile;

  return v_profile;
end;
$$;

-- Drop old 4-arg overload if it exists so PostgREST sees a single clean signature
drop function if exists public.admin_create_staff_user(text, text, text, text);
revoke all on function public.admin_create_staff_user(text, text, text, text, text) from public, anon;
grant execute on function public.admin_create_staff_user(text, text, text, text, text) to authenticated;

-- Update admin_list_staff to include phone
drop function if exists public.admin_list_staff();
create or replace function public.admin_list_staff()
returns table (
  user_id    uuid,
  name       text,
  role       text,
  email      text,
  phone      text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0003', message = 'Only admins can list staff accounts.';
  end if;
  return query
  select sp.user_id, sp.name, sp.role, u.email::text, sp.phone, sp.created_at
  from public.staff_profiles sp
  join auth.users u on u.id = sp.user_id
  order by sp.created_at asc;
end;
$$;

revoke all on function public.admin_list_staff() from public, anon;
grant execute on function public.admin_list_staff() to authenticated;

-- Allow participants to read assigned/delivering volunteer's name & phone for their own orders
drop policy if exists "staff_profiles: participant can read assigned volunteer" on public.staff_profiles;
create policy "staff_profiles: participant can read assigned volunteer"
  on public.staff_profiles for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.participant_user_id = auth.uid()
        and (o.assigned_to = staff_profiles.id or o.delivered_by = staff_profiles.id)
    )
  );

notify pgrst, 'reload schema';
