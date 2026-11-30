-- ============================================================================
--  0002_admin_tools.sql — admin user management, server-side team-ID check,
--  product image storage.
--
--  How to apply: Supabase Dashboard -> SQL Editor -> paste -> Run
--  Idempotent: safe to re-run.
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1. Admin staff management — callable from the admin webapp.
--    Guarded by is_admin(), so a signed-in admin can create/list/remove
--    volunteer & admin accounts from the browser; everyone else is denied.
-- ---------------------------------------------------------------------------

-- Create a staff member (auth user + staff profile) in one call.
create or replace function public.admin_create_staff_user(
  p_email    text,
  p_password text,
  p_name     text,
  p_role     text
)
returns public.staff_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := gen_random_uuid();
  v_profile public.staff_profiles;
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
    jsonb_build_object('full_name', p_name),
    now(), now()
  );

  insert into auth.identities (
    id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
  ) values (
    v_user_id, v_user_id, v_user_id::text, 'email',
    jsonb_build_object('sub', v_user_id::text, 'email', p_email, 'email_verified', true),
    now(), now(), now()
  );

  insert into public.staff_profiles (user_id, name, role)
  values (v_user_id, p_name, p_role)
  returning * into v_profile;

  return v_profile;
end;
$$;

-- List staff members with their sign-in email (admins only).
create or replace function public.admin_list_staff()
returns table (
  user_id    uuid,
  name       text,
  role       text,
  email      text,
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
  select sp.user_id, sp.name, sp.role, u.email::text, sp.created_at
  from public.staff_profiles sp
  join auth.users u on u.id = sp.user_id
  order by sp.created_at asc;
end;
$$;

-- Remove a staff member (auth user + profile, cascade). Can't remove yourself.
create or replace function public.admin_remove_staff(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0003', message = 'Only admins can remove staff accounts.';
  end if;
  if p_user_id = auth.uid() then
    raise exception using errcode = 'P0004', message = 'You cannot remove your own account.';
  end if;
  if not exists (select 1 from public.staff_profiles sp where sp.user_id = p_user_id) then
    raise exception using errcode = 'P0004', message = 'That account is not a staff member.';
  end if;

  delete from auth.users where id = p_user_id;
end;
$$;

-- Resolve a staff/volunteer's sign-in email from their display name (for Name + Password login).
create or replace function public.lookup_volunteer_email(p_name text)
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select u.email::text
  from public.staff_profiles sp
  join auth.users u on u.id = sp.user_id
  where lower(btrim(sp.name)) = lower(btrim(coalesce(p_name, '')))
  order by sp.created_at desc
  limit 1;
$$;

revoke all on function public.admin_create_staff_user(text, text, text, text) from public, anon;
revoke all on function public.admin_list_staff() from public, anon;
revoke all on function public.admin_remove_staff(uuid) from public, anon;
revoke all on function public.lookup_volunteer_email(text) from public;

grant execute on function public.admin_create_staff_user(text, text, text, text) to authenticated;
grant execute on function public.admin_list_staff() to authenticated;
grant execute on function public.admin_remove_staff(uuid) to authenticated;
grant execute on function public.lookup_volunteer_email(text) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- 2. Server-side Team ID verification on delivery.
--    The volunteer app must pass the team ID the volunteer typed; a mismatch
--    is rejected by the database, not just hidden in the UI. Admins may pass
--    null (they can deliver without the physical team check).
--    Default parameter keeps old single-argument calls working for admins.
-- ---------------------------------------------------------------------------

create or replace function public.mark_order_delivered(p_order_id uuid, p_team_id text default null)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if public.current_staff_role() is null then
    raise exception using errcode = 'P0003', message = 'You are not allowed to update orders.';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id;
  if not found then
    raise exception using errcode = 'P0006', message = 'Order not found.';
  end if;

  -- Team ID verification (server-side). Volunteers must confirm the ID at
  -- the table; admins may skip it by passing null.
  if public.current_staff_role() <> 'admin' or p_team_id is not null then
    if upper(btrim(coalesce(p_team_id, ''))) <> upper(btrim(v_order.team_id)) then
      raise exception using errcode = 'P0004',
        message = 'Team ID does not match this order. Verify the team at the table and try again.';
    end if;
  end if;

  update public.orders o
     set order_status = 'delivered',
         delivered_at = now(),
         delivered_by = (select sp.id from public.staff_profiles sp where sp.user_id = auth.uid())
   where o.id = p_order_id
     and o.order_status = 'pending'
  returning o.* into v_order;

  if found then
    return v_order;
  end if;

  -- Already delivered (double swipe / another volunteer got there first):
  -- still enforce the team check, then return the current state.
  select * into v_order
  from public.orders o
  where o.id = p_order_id and o.order_status = 'delivered';
  if found then
    return v_order;
  end if;

  raise exception using errcode = 'P0006', message = 'Order not found.';
end;
$$;

revoke all on function public.mark_order_delivered(uuid, text) from public, anon;
grant execute on function public.mark_order_delivered(uuid, text) to authenticated;

-- Retire the old single-argument version (calls with only p_order_id now hit
-- the new function via its default parameter).
drop function if exists public.mark_order_delivered(uuid);


-- ---------------------------------------------------------------------------
-- 3. Product image storage — public bucket + admin-only writes.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "product-images: public read" on storage.objects;
drop policy if exists "product-images: admin write" on storage.objects;
drop policy if exists "product-images: admin update" on storage.objects;
drop policy if exists "product-images: admin delete" on storage.objects;

create policy "product-images: public read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

create policy "product-images: admin write"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

create policy "product-images: admin update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

create policy "product-images: admin delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
