-- ============================================================================
--  Hackathon Snack Ordering & Delivery System
--  0001_init.sql — schema, constraints, RLS policies, RPC functions, Realtime
--
--  How to apply: Supabase Dashboard -> SQL Editor -> paste this file -> Run
--  The script is idempotent: it can be re-run safely.
--
--  It creates NO demo orders and NO fake users. Products are added later
--  through the admin UI, staff accounts through the setup SQL (see README).
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create sequence if not exists public.order_number_seq start with 1001;

create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text not null default '',
  price       numeric(10,2) not null,
  image_url   text,
  available   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint products_name_check  check (char_length(btrim(name)) between 1 and 80),
  constraint products_price_check check (price >= 0)
);

create table if not exists public.staff_profiles (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references auth.users (id) on delete cascade,
  name       text not null,
  role       text not null,
  created_at timestamptz not null default now(),
  constraint staff_profiles_name_check check (char_length(btrim(name)) between 1 and 80),
  constraint staff_profiles_role_check check (role in ('admin', 'volunteer'))
);

create table if not exists public.orders (
  id                  uuid primary key default gen_random_uuid(),
  order_number        text not null unique,
  -- client-generated id makes order creation idempotent (double taps, retries)
  client_request_id   uuid not null unique,
  -- the anonymous participant session that placed the order (RLS scopes reads)
  participant_user_id uuid not null references auth.users (id) on delete cascade,
  team_id             text not null,
  leader_name         text not null,
  table_number        text not null,
  phone               text not null,
  total_amount        numeric(10,2) not null,
  payment_method      text not null,
  payment_status      text not null default 'unpaid',
  order_status        text not null default 'pending',
  created_at          timestamptz not null default now(),
  delivered_at        timestamptz,
  delivered_by        uuid references public.staff_profiles (id),
  constraint orders_payment_method_check check (payment_method in ('cash', 'upi')),
  constraint orders_payment_status_check check (payment_status in ('unpaid', 'paid', 'failed')),
  constraint orders_status_check         check (order_status in ('pending', 'delivered')),
  constraint orders_delivered_consistent check (
    (order_status = 'pending'
      and delivered_at is null
      and delivered_by is null)
    or
    (order_status = 'delivered'
      and delivered_at is not null
      and delivered_by is not null)
  )
);

create table if not exists public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  product_id   uuid not null references public.products (id),
  -- snapshot at order time so history stays correct if the product changes
  product_name text not null,
  price        numeric(10,2) not null,
  quantity     integer not null,
  created_at   timestamptz not null default now(),
  constraint order_items_price_check    check (price >= 0),
  constraint order_items_quantity_check check (quantity > 0),
  constraint order_items_order_product_unique unique (order_id, product_id)
);


-- ---------------------------------------------------------------------------
-- 2. Indexes (frequently queried / filtered / sorted columns)
-- ---------------------------------------------------------------------------

create index if not exists orders_team_id_idx           on public.orders (team_id);
create index if not exists orders_table_number_idx      on public.orders (table_number);
create index if not exists orders_phone_idx             on public.orders (phone);
create index if not exists orders_created_at_idx        on public.orders (created_at desc);
create index if not exists orders_status_created_idx    on public.orders (order_status, created_at);
create index if not exists orders_participant_created_idx on public.orders (participant_user_id, created_at desc);
create index if not exists order_items_order_id_idx     on public.order_items (order_id);
create index if not exists products_available_idx       on public.products (available);


-- ---------------------------------------------------------------------------
-- 3. Staff role helpers (used by every policy and function)
--    SECURITY DEFINER avoids recursion: the staff_profiles policy calls these.
-- ---------------------------------------------------------------------------

create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select sp.role
  from public.staff_profiles sp
  where sp.user_id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
as $$
  select public.current_staff_role() is not null;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select public.current_staff_role() = 'admin';
$$;


-- ---------------------------------------------------------------------------
-- 4. Row Level Security
--
--    Participants use an anonymous Supabase Auth session (role authenticated,
--    no staff_profiles row). Staff are normal email/password users with a
--    staff_profiles row. Writes to orders/order_items/staff_profiles only go
--    through the SECURITY DEFINER functions below — there are no direct
--    INSERT/UPDATE/DELETE policies on those tables.
-- ---------------------------------------------------------------------------

alter table public.products       enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.orders         enable row level security;
alter table public.order_items    enable row level security;

drop policy if exists "products: everyone signed in can read"    on public.products;
drop policy if exists "products: only admin can insert"           on public.products;
drop policy if exists "products: only admin can update"           on public.products;
drop policy if exists "staff_profiles: read own profile or staff" on public.staff_profiles;
drop policy if exists "orders: read own orders or staff"          on public.orders;
drop policy if exists "order_items: read via parent order"        on public.order_items;

-- Realtime availability updates require every participant to read products.
create policy "products: everyone signed in can read"
  on public.products for select
  to authenticated
  using (true);

create policy "products: only admin can insert"
  on public.products for insert
  to authenticated
  with check (public.is_admin());

create policy "products: only admin can update"
  on public.products for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "staff_profiles: read own profile or staff"
  on public.staff_profiles for select
  to authenticated
  using (user_id = auth.uid() or public.is_staff());

create policy "orders: read own orders or staff"
  on public.orders for select
  to authenticated
  using (participant_user_id = auth.uid() or public.is_staff());

create policy "order_items: read via parent order"
  on public.order_items for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and (o.participant_user_id = auth.uid() or public.is_staff())
    )
  );


-- ---------------------------------------------------------------------------
-- 5. Table privileges (belt and braces on top of RLS)
-- ---------------------------------------------------------------------------

revoke all on public.products, public.staff_profiles, public.orders, public.order_items from anon;
grant select, insert, update, delete on public.products, public.staff_profiles, public.orders, public.order_items to authenticated;


-- ---------------------------------------------------------------------------
-- 6. Order creation — the only way an order gets created.
--
--    SECURITY DEFINER + server-side validation. The client never sends prices:
--    the total is computed from the products table, and every product row is
--    locked FOR SHARE so the admin's availability toggle and this order are
--    serialized — an unavailable product can never end up in a new order.
-- ---------------------------------------------------------------------------
create or replace function public.create_order(
  p_request_id     uuid,
  p_team_id        text,
  p_leader_name    text,
  p_table_number   text,
  p_phone          text,
  p_payment_method text,
  p_items          jsonb          -- [{"product_id": "...", "quantity": 2}, ...]
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id  uuid := auth.uid();
  v_order    public.orders;
  v_lines    jsonb;
  v_line     jsonb;
  v_ids      uuid[] := '{}';
  v_locked   uuid[] := '{}';
  v_out      text[] := '{}';
  v_rec      record;
  v_total    numeric(10,2);
begin
  if v_user_id is null then
    raise exception using errcode = 'P0003', message = 'Your session has expired. Please reload the page.';
  end if;

  if p_request_id is null then
    raise exception using errcode = 'P0004', message = 'Invalid order request. Please reload the page.';
  end if;

  -- Idempotency: a retried request (double tap, flaky network) returns the order
  -- it already created instead of creating a second one.
  select * into v_order
  from public.orders o
  where o.client_request_id = p_request_id
    and o.participant_user_id = v_user_id;
  if found then
    return v_order;
  end if;

  -- Contact details ---------------------------------------------------------
  p_team_id      := upper(btrim(coalesce(p_team_id, '')));
  p_leader_name  := btrim(coalesce(p_leader_name, ''));
  p_table_number := upper(btrim(coalesce(p_table_number, '')));
  p_phone        := btrim(coalesce(p_phone, ''));

  if p_team_id = '' or char_length(p_team_id) > 40 then
    raise exception using errcode = 'P0004', message = 'Enter your team ID (up to 40 characters).';
  end if;
  if p_leader_name = '' or char_length(p_leader_name) > 60 then
    raise exception using errcode = 'P0004', message = 'Enter the team leader''s name (up to 60 characters).';
  end if;
  if p_table_number = '' or char_length(p_table_number) > 20 then
    raise exception using errcode = 'P0004', message = 'Enter your table number (up to 20 characters).';
  end if;
  if p_phone !~ '^[0-9]{10}$' then
    raise exception using errcode = 'P0004', message = 'Enter a valid 10-digit phone number.';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'upi') then
    raise exception using errcode = 'P0004', message = 'Choose a payment method.';
  end if;

  -- Cart items --------------------------------------------------------------
  v_lines := coalesce(p_items, '[]'::jsonb);
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception using errcode = 'P0004', message = 'Your cart is empty.';
  end if;
  if jsonb_array_length(v_lines) > 40 then
    raise exception using errcode = 'P0004', message = 'Too many different items in one order.';
  end if;

  begin
    for v_line in select l.value from jsonb_array_elements(v_lines) l loop
      if v_line->>'product_id' is null or (v_line->>'product_id')::uuid is null then
        raise exception using errcode = 'P0004', message = 'Invalid cart item.';
      end if;
      if coalesce((v_line->>'quantity')::int, 0) < 1 or (v_line->>'quantity')::int > 50 then
        raise exception using errcode = 'P0004', message = 'Invalid quantity.';
      end if;
      v_ids := v_ids || (v_line->>'product_id')::uuid;
    end loop;
  exception
    when invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = 'P0004', message = 'Invalid cart item.';
  end;

  if (select count(distinct x) from unnest(v_ids) x) <> cardinality(v_ids) then
    raise exception using errcode = 'P0004', message = 'Duplicate cart item.';
  end if;

  -- Lock every ordered product row. The lock is held until commit, so
  -- `available`/`price` cannot change underneath us, and a toggle that
  -- committed before we got here is already visible on this row.
  for v_rec in
    select p.id, p.available, p.name
    from public.products p
    where p.id = any(v_ids)
    order by p.id
    for share
  loop
    v_locked := v_locked || v_rec.id;
    if not v_rec.available then
      v_out := v_out || v_rec.name;
    end if;
  end loop;

  if cardinality(v_locked) <> cardinality(v_ids) then
    raise exception using errcode = 'P0004',
      message = 'Some items are no longer on the menu. Please refresh your cart and try again.';
  end if;

  if array_length(v_out, 1) > 0 then
    raise exception using errcode = 'P0005',
      message = 'Sorry, these items just went out of stock: ' || array_to_string(v_out, ', ');
  end if;

  -- Total from database prices (never from the client)
  select sum(p.price * (l.value->>'quantity')::int)
    into v_total
  from jsonb_array_elements(v_lines) l
  join public.products p on p.id = (l.value->>'product_id')::uuid;

  insert into public.orders as o (
    order_number, client_request_id, participant_user_id,
    team_id, leader_name, table_number, phone,
    total_amount, payment_method, payment_status, order_status
  ) values (
    lpad(nextval('public.order_number_seq')::text, 4, '0'),
    p_request_id, v_user_id,
    p_team_id, p_leader_name, p_table_number, p_phone,
    v_total, p_payment_method, 'unpaid', 'pending'
  )
  on conflict (client_request_id) do nothing
  returning o.* into v_order;

  if not found then
    -- a concurrent duplicate request won the race; hand back its order
    select * into v_order
    from public.orders o
    where o.client_request_id = p_request_id;
    return v_order;
  end if;

  insert into public.order_items (order_id, product_id, product_name, price, quantity)
  select v_order.id, p.id, p.name, p.price, (l.value->>'quantity')::int
  from jsonb_array_elements(v_lines) l
  join public.products p on p.id = (l.value->>'product_id')::uuid;

  return v_order;
end;
$$;


-- ---------------------------------------------------------------------------
-- 7. Mark delivered — volunteer/admin only. The WHERE clause makes a second
--    swipe (or two volunteers racing) a no-op instead of a duplicate delivery.
-- ---------------------------------------------------------------------------
create or replace function public.mark_order_delivered(p_order_id uuid)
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
  -- return the current state so the client can treat it as done.
  select * into v_order
  from public.orders o
  where o.id = p_order_id and o.order_status = 'delivered';
  if found then
    return v_order;
  end if;

  raise exception using errcode = 'P0006', message = 'Order not found.';
end;
$$;


-- ---------------------------------------------------------------------------
-- 8. Dashboard statistics — one aggregate query instead of pulling every row
-- ---------------------------------------------------------------------------
create or replace function public.get_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_staff_role() is null then
    raise exception using errcode = 'P0003', message = 'You are not allowed to view statistics.';
  end if;

  return (
    select jsonb_build_object(
      'total_orders', count(*),
      'delivered',    count(*) filter (where o.order_status = 'delivered'),
      'pending',      count(*) filter (where o.order_status = 'pending'),
      'total_sales',  coalesce(sum(o.total_amount), 0),
      'cash_sales',   coalesce(sum(o.total_amount) filter (where o.payment_method = 'cash'), 0),
      'upi_sales',    coalesce(sum(o.total_amount) filter (where o.payment_method = 'upi'), 0)
    )
    from public.orders o
  );
end;
$$;


-- ---------------------------------------------------------------------------
-- 9. Staff setup helpers — ONLY for the SQL Editor (runs as postgres).
--    anon/authenticated cannot execute these, so nobody can make themselves
--    an admin from the browser.
-- ---------------------------------------------------------------------------

-- Create a staff member in one call: auth user (email + password, confirmed)
-- plus the staff profile with the given role.
create or replace function public.create_staff_user(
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
  p_email := lower(btrim(coalesce(p_email, '')));
  p_name  := btrim(coalesce(p_name, ''));
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Invalid email address.';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'Password must be at least 8 characters.';
  end if;
  if p_name = '' then
    raise exception 'Name is required.';
  end if;
  if p_role is null or p_role not in ('admin', 'volunteer') then
    raise exception 'Role must be ''admin'' or ''volunteer''.';
  end if;
  if exists (select 1 from auth.users u where u.email = p_email) then
    raise exception 'A user with this email already exists. Use public.upsert_staff_profile instead.';
  end if;

  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_sent_at
  ) values (
    v_user_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_name),
    now(), now(), now()
  );

  insert into auth.identities (
    user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
  ) values (
    v_user_id, v_user_id::text, 'email',
    jsonb_build_object('sub', v_user_id::text, 'email', p_email, 'email_verified', true),
    now(), now(), now()
  );

  insert into public.staff_profiles (user_id, name, role)
  values (v_user_id, p_name, p_role)
  returning * into v_profile;

  return v_profile;
end;
$$;

-- Register (or change the role of) a staff member whose auth user already
-- exists, e.g. one created in Dashboard -> Authentication -> Users -> Add user.
create or replace function public.upsert_staff_profile(
  p_user_id uuid,
  p_name    text,
  p_role    text
)
returns public.staff_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.staff_profiles;
begin
  p_name := btrim(coalesce(p_name, ''));
  if p_name = '' then
    raise exception 'Name is required.';
  end if;
  if p_role is null or p_role not in ('admin', 'volunteer') then
    raise exception 'Role must be ''admin'' or ''volunteer''.';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'No auth user with id %', p_user_id;
  end if;

  insert into public.staff_profiles as sp (user_id, name, role)
  values (p_user_id, p_name, p_role)
  on conflict (user_id) do update
    set name = excluded.name, role = excluded.role
  returning sp.* into v_profile;

  return v_profile;
end;
$$;


-- ---------------------------------------------------------------------------
-- 10. Function privileges
--     create_order / mark_order_delivered / get_dashboard_stats are callable
--     by any signed-in session; each one checks the staff role it needs.
--     The staff setup helpers are locked to the SQL Editor (postgres) and the
--     service role — never to a browser.
-- ---------------------------------------------------------------------------

revoke all on function public.create_order(uuid, text, text, text, text, text, jsonb) from public, anon;
revoke all on function public.mark_order_delivered(uuid) from public, anon;
revoke all on function public.get_dashboard_stats() from public, anon;
revoke all on function public.create_staff_user(text, text, text, text) from public, anon, authenticated;
revoke all on function public.upsert_staff_profile(uuid, text, text) from public, anon, authenticated;

grant execute on function public.create_order(uuid, text, text, text, text, text, jsonb) to authenticated;
grant execute on function public.mark_order_delivered(uuid) to authenticated;
grant execute on function public.get_dashboard_stats() to authenticated;

grant execute on function public.create_staff_user(text, text, text, text) to service_role;
grant execute on function public.upsert_staff_profile(uuid, text, text) to service_role;


-- ---------------------------------------------------------------------------
-- 11. Keep products.updated_at in sync
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 12. Realtime — push changes to every connected client
--     (RLS is applied by Realtime, so participants only receive their own
--     orders, and staff receive everything)
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'products'
  ) then
    alter publication supabase_realtime add table public.products;
  end if;
end;
$$;
