-- ============================================================================
--  0004_volunteer_assignment.sql
--  Centralized Volunteer Order Assignment System:
--    - LIFO waiting order queue (newest order first: ORDER BY created_at DESC)
--    - Round-robin volunteer rotation (central next_volunteer_index pointer)
--    - Volunteer availability (AVAILABLE / BUSY / OFFLINE)
--    - Accept / Decline / 20s Timeout with automatic reassignment
--    - Full order_assignments audit history
--    - Strict RLS: volunteers only see orders assigned to them
--    - Advisory-locked atomic RPCs preventing duplicate assignments
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Extend staff_profiles with availability_status & last_seen_at
-- ---------------------------------------------------------------------------

alter table public.staff_profiles
  add column if not exists availability_status text not null default 'OFFLINE',
  add column if not exists last_seen_at timestamptz not null default now();

alter table public.staff_profiles
  drop constraint if exists staff_profiles_availability_check;

alter table public.staff_profiles
  add constraint staff_profiles_availability_check
  check (availability_status in ('AVAILABLE', 'BUSY', 'OFFLINE'));

create index if not exists staff_profiles_rotation_idx
  on public.staff_profiles (role, availability_status, created_at asc, id asc);


-- ---------------------------------------------------------------------------
-- 2. Central rotation & timeout configuration (single-row table)
-- ---------------------------------------------------------------------------

create table if not exists public.assignment_config (
  id                     integer primary key default 1 check (id = 1),
  accept_timeout_seconds integer not null default 20 check (accept_timeout_seconds between 5 and 300),
  next_volunteer_index   integer not null default 0 check (next_volunteer_index >= 0),
  updated_at             timestamptz not null default now()
);

insert into public.assignment_config (id, accept_timeout_seconds, next_volunteer_index)
values (1, 20, 0)
on conflict (id) do nothing;

alter table public.assignment_config enable row level security;

drop policy if exists "assignment_config: staff can read" on public.assignment_config;
create policy "assignment_config: staff can read"
  on public.assignment_config for select
  to authenticated
  using (public.is_staff());

grant select on public.assignment_config to authenticated;
revoke all on public.assignment_config from anon;


-- ---------------------------------------------------------------------------
-- 3. Extend orders with assignment state columns
-- ---------------------------------------------------------------------------

alter table public.orders
  add column if not exists assigned_to uuid references public.staff_profiles (id) on delete set null,
  add column if not exists assignment_status text not null default 'WAITING',
  add column if not exists assigned_at timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists assignment_expires_at timestamptz,
  add column if not exists declined_at timestamptz;

alter table public.orders
  drop constraint if exists orders_assignment_status_check;

alter table public.orders
  add constraint orders_assignment_status_check
  check (assignment_status in ('WAITING', 'ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY', 'COMPLETED', 'EXPIRED', 'DECLINED'));

create index if not exists orders_waiting_lifo_idx
  on public.orders (created_at desc, order_number desc)
  where order_status = 'pending' and assignment_status = 'WAITING';

create index if not exists orders_assigned_to_idx
  on public.orders (assigned_to, assignment_status)
  where order_status = 'pending';

create index if not exists orders_expires_at_idx
  on public.orders (assignment_expires_at)
  where order_status = 'pending' and assignment_status = 'ASSIGNED';


-- ---------------------------------------------------------------------------
-- 4. Assignment history table (order_assignments)
-- ---------------------------------------------------------------------------

create table if not exists public.order_assignments (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  volunteer_id uuid not null references public.staff_profiles (id) on delete cascade,
  assigned_at  timestamptz not null default now(),
  accepted_at  timestamptz,
  declined_at  timestamptz,
  expired_at   timestamptz,
  completed_at timestamptz,
  status       text not null default 'ASSIGNED',
  constraint order_assignments_status_check
    check (status in ('ASSIGNED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'COMPLETED'))
);

create index if not exists order_assignments_order_idx
  on public.order_assignments (order_id, assigned_at desc);

create index if not exists order_assignments_volunteer_idx
  on public.order_assignments (volunteer_id, assigned_at desc);

alter table public.order_assignments enable row level security;
revoke all on public.order_assignments from anon;
grant select on public.order_assignments to authenticated;


-- ---------------------------------------------------------------------------
-- 5. Helper & Strict RLS Policies
--    Volunteers can ONLY view orders currently assigned to them or delivered
--    by them. Admins see all orders. Participants see their own orders.
-- ---------------------------------------------------------------------------

create or replace function public.current_staff_profile_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select sp.id
  from public.staff_profiles sp
  where sp.user_id = auth.uid();
$$;

drop policy if exists "orders: read own orders or staff" on public.orders;
drop policy if exists "orders: read own orders or assigned volunteer or admin" on public.orders;
create policy "orders: read own orders or assigned volunteer or admin"
  on public.orders for select
  to authenticated
  using (
    participant_user_id = auth.uid()
    or public.is_admin()
    or (
      public.current_staff_role() = 'volunteer'
      and (
        assigned_to = public.current_staff_profile_id()
        or delivered_by = public.current_staff_profile_id()
      )
    )
  );

drop policy if exists "order_items: read via parent order" on public.order_items;
create policy "order_items: read via parent order"
  on public.order_items for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and (
          o.participant_user_id = auth.uid()
          or public.is_admin()
          or (
            public.current_staff_role() = 'volunteer'
            and (
              o.assigned_to = public.current_staff_profile_id()
              or o.delivered_by = public.current_staff_profile_id()
            )
          )
        )
    )
  );

drop policy if exists "order_assignments: admin or own volunteer" on public.order_assignments;
create policy "order_assignments: admin or own volunteer"
  on public.order_assignments for select
  to authenticated
  using (
    public.is_admin()
    or volunteer_id = public.current_staff_profile_id()
  );


-- ---------------------------------------------------------------------------
-- 6. Atomic Expiry & Reassignment Helper
--    Expires any ASSIGNED order past assignment_expires_at, frees the timed-out
--    volunteer (unless they have another active order), and returns the order
--    to WAITING. Must be called inside the assignment advisory lock.
-- ---------------------------------------------------------------------------

create or replace function public._expire_stale_assignments_locked()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec           record;
  v_expired_count integer := 0;
begin
  for v_rec in
    select o.id as order_id, o.assigned_to as volunteer_id
    from public.orders o
    where o.order_status = 'pending'
      and o.assignment_status = 'ASSIGNED'
      and o.assignment_expires_at is not null
      and o.assignment_expires_at <= now()
    for update of o
  loop
    update public.order_assignments oa
    set status = 'EXPIRED',
        expired_at = now()
    where oa.id = (
      select oa2.id
      from public.order_assignments oa2
      where oa2.order_id = v_rec.order_id
        and oa2.volunteer_id = v_rec.volunteer_id
        and oa2.status = 'ASSIGNED'
      order by oa2.assigned_at desc
      limit 1
    );

    update public.orders
    set assigned_to = null,
        assignment_status = 'WAITING',
        assigned_at = null,
        assignment_expires_at = null
    where id = v_rec.order_id;

    if v_rec.volunteer_id is not null then
      update public.staff_profiles sp
      set availability_status = 'AVAILABLE'
      where sp.id = v_rec.volunteer_id
        and sp.availability_status = 'BUSY'
        and not exists (
          select 1 from public.orders o2
          where o2.assigned_to = v_rec.volunteer_id
            and o2.order_status = 'pending'
            and o2.assignment_status in ('ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY')
        );
    end if;

    v_expired_count := v_expired_count + 1;
  end loop;

  return v_expired_count;
end;
$$;


-- ---------------------------------------------------------------------------
-- 7. Atomic Assignment Engine: assign_next_order(p_exclude_volunteer_id)
--    1. Acquires transaction advisory lock (prevents all race conditions).
--    2. Expires any timed-out ASSIGNED orders back to WAITING.
--    3. Loops while there are WAITING orders and AVAILABLE volunteers:
--       - Picks newest WAITING order (LIFO: ORDER BY created_at DESC).
--       - Picks next AVAILABLE volunteer in round-robin order starting from
--         assignment_config.next_volunteer_index.
--       - Sets order -> ASSIGNED, volunteer -> BUSY, logs order_assignments,
--         advances next_volunteer_index.
-- ---------------------------------------------------------------------------

create or replace function public.assign_next_order(
  p_exclude_volunteer_id uuid default null
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config          public.assignment_config;
  v_volunteers      public.staff_profiles[];
  v_vol_count       integer;
  v_order           public.orders;
  v_first_assigned  public.orders;
  v_candidate       public.staff_profiles;
  v_start_idx       integer;
  v_found_idx       integer;
  v_k               integer;
  v_idx             integer;
  v_last_timed_out  uuid;
begin
  -- Serialize all assignment mutations across concurrent connections
  perform pg_advisory_xact_lock(90210);

  -- Step 1: Expire any timed-out assignments first
  perform public._expire_stale_assignments_locked();

  -- Step 2: Lock config row
  select * into v_config
  from public.assignment_config
  where id = 1
  for update;

  -- Step 3: Load & lock volunteers in deterministic round-robin order
  select array_agg(sp order by sp.created_at asc, sp.id asc)
  into v_volunteers
  from public.staff_profiles sp
  where sp.role = 'volunteer';

  v_vol_count := coalesce(array_length(v_volunteers, 1), 0);
  if v_vol_count = 0 then
    return null;
  end if;

  -- Lock those volunteer rows to prevent concurrent availability races
  perform 1
  from public.staff_profiles sp
  where sp.role = 'volunteer'
  order by sp.created_at asc, sp.id asc
  for update;

  -- Step 4: Match waiting LIFO orders to available round-robin volunteers
  loop
    select o.* into v_order
    from public.orders o
    where o.order_status = 'pending'
      and o.assignment_status = 'WAITING'
    order by o.created_at desc, o.order_number desc
    limit 1
    for update skip locked;

    exit when v_order.id is null;

    -- Avoid immediately re-assigning to the volunteer who just expired/declined this order
    select oa.volunteer_id into v_last_timed_out
    from public.order_assignments oa
    where oa.order_id = v_order.id
      and oa.status in ('EXPIRED', 'DECLINED')
      and oa.assigned_at > now() - interval '30 seconds'
    order by oa.assigned_at desc
    limit 1;

    v_start_idx := v_config.next_volunteer_index % v_vol_count;
    v_found_idx := null;
    v_candidate := null;

    -- Refresh candidate statuses inside loop
    for v_k in 0..(v_vol_count - 1) loop
      v_idx := (v_start_idx + v_k) % v_vol_count;
      select * into v_candidate
      from public.staff_profiles sp
      where sp.id = v_volunteers[v_idx + 1].id;

      if v_candidate.availability_status = 'AVAILABLE'
         and (p_exclude_volunteer_id is null or v_candidate.id <> p_exclude_volunteer_id)
         and (v_last_timed_out is null or v_candidate.id <> v_last_timed_out) then
        v_found_idx := v_idx;
        exit;
      end if;
    end loop;

    -- No eligible available volunteer found right now
    exit when v_found_idx is null;

    -- Advance rotation pointer past the chosen volunteer
    v_config.next_volunteer_index := (v_found_idx + 1) % v_vol_count;

    update public.assignment_config
    set next_volunteer_index = v_config.next_volunteer_index,
        updated_at = now()
    where id = 1;

    -- Assign the order
    update public.orders
    set assigned_to = v_candidate.id,
        assignment_status = 'ASSIGNED',
        assigned_at = now(),
        assignment_expires_at = now() + (v_config.accept_timeout_seconds || ' seconds')::interval,
        declined_at = null
    where id = v_order.id
    returning * into v_order;

    -- Mark volunteer BUSY
    update public.staff_profiles
    set availability_status = 'BUSY'
    where id = v_candidate.id;

    -- Log assignment history
    insert into public.order_assignments (order_id, volunteer_id, assigned_at, status)
    values (v_order.id, v_candidate.id, v_order.assigned_at, 'ASSIGNED');

    if v_first_assigned.id is null then
      v_first_assigned := v_order;
    end if;

    -- Only apply p_exclude_volunteer_id to the first assignment attempt
    p_exclude_volunteer_id := null;
  end loop;

  return v_first_assigned;
end;
$$;


-- ---------------------------------------------------------------------------
-- 8. Auto-assign trigger when a new pending order is inserted
-- ---------------------------------------------------------------------------

create or replace function public.trg_orders_auto_assign()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.order_status = 'pending' and new.assignment_status = 'WAITING' then
    perform public.assign_next_order();
  end if;
  return new;
end;
$$;

drop trigger if exists orders_auto_assign_trigger on public.orders;
create trigger orders_auto_assign_trigger
  after insert on public.orders
  for each row execute function public.trg_orders_auto_assign();


-- ---------------------------------------------------------------------------
-- 9. Volunteer & Admin RPCs: Accept, Decline, Expire, Availability, Deliver
-- ---------------------------------------------------------------------------

-- Volunteer accepts their currently assigned order
create or replace function public.accept_assigned_order(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff public.staff_profiles;
  v_order public.orders;
begin
  select * into v_staff
  from public.staff_profiles
  where user_id = auth.uid();

  if v_staff.id is null or v_staff.role not in ('volunteer', 'admin') then
    raise exception using errcode = 'P0003', message = 'Only staff can accept orders.';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if v_order.id is null then
    raise exception using errcode = 'P0002', message = 'Order not found.';
  end if;

  if v_order.assigned_to <> v_staff.id then
    raise exception using errcode = 'P0003', message = 'This order is not assigned to you.';
  end if;

  if v_order.order_status <> 'pending' then
    raise exception using errcode = 'P0004', message = 'Order is already delivered.';
  end if;

  if v_order.assignment_status = 'ACCEPTED' then
    return v_order;
  end if;

  if v_order.assignment_status <> 'ASSIGNED' then
    raise exception using errcode = 'P0004', message = 'Order is no longer awaiting acceptance.';
  end if;

  if v_order.assignment_expires_at is not null and v_order.assignment_expires_at <= now() then
    perform public.assign_next_order();
    raise exception using errcode = 'P0004', message = 'Acceptance window expired. Order was reassigned.';
  end if;

  update public.orders
  set assignment_status = 'ACCEPTED',
      accepted_at = now(),
      assignment_expires_at = null
  where id = v_order.id
  returning * into v_order;

  update public.order_assignments oa
  set status = 'ACCEPTED',
      accepted_at = v_order.accepted_at
  where oa.id = (
    select oa2.id
    from public.order_assignments oa2
    where oa2.order_id = v_order.id
      and oa2.volunteer_id = v_staff.id
      and oa2.status = 'ASSIGNED'
    order by oa2.assigned_at desc
    limit 1
  );

  update public.staff_profiles
  set availability_status = 'BUSY',
      last_seen_at = now()
  where id = v_staff.id;

  return v_order;
end;
$$;

-- Volunteer declines their currently assigned order -> reassigns to next eligible volunteer
create or replace function public.decline_assigned_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff public.staff_profiles;
  v_order public.orders;
begin
  select * into v_staff
  from public.staff_profiles
  where user_id = auth.uid();

  if v_staff.id is null or v_staff.role not in ('volunteer', 'admin') then
    raise exception using errcode = 'P0003', message = 'Only staff can decline orders.';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if v_order.id is null then
    raise exception using errcode = 'P0002', message = 'Order not found.';
  end if;

  if v_order.assigned_to <> v_staff.id then
    raise exception using errcode = 'P0003', message = 'This order is not assigned to you.';
  end if;

  if v_order.order_status <> 'pending' or v_order.assignment_status <> 'ASSIGNED' then
    raise exception using errcode = 'P0004', message = 'Only an unaccepted assigned order can be declined.';
  end if;

  update public.order_assignments oa
  set status = 'DECLINED',
      declined_at = now()
  where oa.id = (
    select oa2.id
    from public.order_assignments oa2
    where oa2.order_id = v_order.id
      and oa2.volunteer_id = v_staff.id
      and oa2.status = 'ASSIGNED'
    order by oa2.assigned_at desc
    limit 1
  );

  update public.orders
  set assigned_to = null,
      assignment_status = 'WAITING',
      assigned_at = null,
      assignment_expires_at = null,
      declined_at = now()
  where id = v_order.id;

  update public.staff_profiles
  set availability_status = 'AVAILABLE',
      last_seen_at = now()
  where id = v_staff.id;

  -- Immediately reassign to the next available volunteer (skipping the one who declined)
  perform public.assign_next_order(v_staff.id);
end;
$$;

-- Callable by any staff client when a 20s countdown hits 0 (or on heartbeat)
create or replace function public.expire_and_reassign_orders()
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception using errcode = 'P0003', message = 'Only staff can trigger assignment rotation.';
  end if;
  return public.assign_next_order();
end;
$$;

-- Volunteer toggles AVAILABLE / OFFLINE (cannot switch away from BUSY while holding an active order)
create or replace function public.set_volunteer_availability(p_status text)
returns public.staff_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff     public.staff_profiles;
  v_has_order boolean;
begin
  if p_status is null or p_status not in ('AVAILABLE', 'OFFLINE') then
    raise exception using errcode = 'P0004', message = 'Availability must be AVAILABLE or OFFLINE.';
  end if;

  select * into v_staff
  from public.staff_profiles
  where user_id = auth.uid()
  for update;

  if v_staff.id is null then
    raise exception using errcode = 'P0003', message = 'Staff profile not found.';
  end if;

  select exists (
    select 1 from public.orders o
    where o.assigned_to = v_staff.id
      and o.order_status = 'pending'
      and o.assignment_status in ('ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY')
  ) into v_has_order;

  if v_has_order then
    update public.staff_profiles
    set availability_status = 'BUSY',
        last_seen_at = now()
    where id = v_staff.id
    returning * into v_staff;
    return v_staff;
  end if;

  update public.staff_profiles
  set availability_status = p_status,
      last_seen_at = now()
  where id = v_staff.id
  returning * into v_staff;

  if p_status = 'AVAILABLE' then
    perform public.assign_next_order();
    select * into v_staff from public.staff_profiles where id = v_staff.id;
  end if;

  return v_staff;
end;
$$;

-- Update mark_order_delivered to enforce assignment ownership, log completion, free volunteer, and assign next
create or replace function public.mark_order_delivered(p_order_id uuid, p_team_id text default null)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff public.staff_profiles;
  v_order public.orders;
begin
  select * into v_staff
  from public.staff_profiles sp
  where sp.user_id = auth.uid();

  if v_staff.id is null then
    raise exception using errcode = 'P0003', message = 'Only staff can mark orders delivered.';
  end if;

  select * into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if v_order.id is null then
    raise exception using errcode = 'P0002', message = 'Order not found.';
  end if;

  if v_order.order_status = 'delivered' then
    return v_order;
  end if;

  if v_staff.role = 'volunteer' then
    if v_order.assigned_to <> v_staff.id or v_order.assignment_status not in ('ACCEPTED', 'OUT_FOR_DELIVERY') then
      raise exception using errcode = 'P0003', message = 'You must accept your assigned order before marking it delivered.';
    end if;

    if p_team_id is null or upper(btrim(p_team_id)) <> upper(btrim(v_order.team_id)) then
      raise exception using errcode = 'P0004', message = 'Team ID does not match. Confirm the Team ID at the table.';
    end if;
  end if;

  update public.orders
  set order_status = 'delivered',
      assignment_status = 'COMPLETED',
      delivered_at = now(),
      delivered_by = v_staff.id,
      assignment_expires_at = null
  where id = v_order.id
  returning * into v_order;

  update public.order_assignments oa
  set status = 'COMPLETED',
      completed_at = v_order.delivered_at
  where oa.id = (
    select oa2.id
    from public.order_assignments oa2
    where oa2.order_id = v_order.id
      and oa2.volunteer_id = coalesce(v_order.assigned_to, v_staff.id)
      and oa2.status in ('ASSIGNED', 'ACCEPTED')
    order by oa2.assigned_at desc
    limit 1
  );

  if v_order.assigned_to is not null then
    update public.staff_profiles
    set availability_status = 'AVAILABLE',
        last_seen_at = now()
    where id = v_order.assigned_to;
  end if;

  -- Immediately dispatch next waiting LIFO order if any
  perform public.assign_next_order();

  return v_order;
end;
$$;

-- Admin configurable acceptance timeout
create or replace function public.admin_update_assignment_config(p_accept_timeout_seconds integer)
returns public.assignment_config
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.assignment_config;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0003', message = 'Only admins can update assignment settings.';
  end if;
  if p_accept_timeout_seconds is null or p_accept_timeout_seconds < 5 or p_accept_timeout_seconds > 300 then
    raise exception using errcode = 'P0004', message = 'Timeout must be between 5 and 300 seconds.';
  end if;
  update public.assignment_config
  set accept_timeout_seconds = p_accept_timeout_seconds,
      updated_at = now()
  where id = 1
  returning * into v_cfg;
  return v_cfg;
end;
$$;

-- Function grants
revoke all on function public._expire_stale_assignments_locked() from public, anon, authenticated;
revoke all on function public.assign_next_order(uuid) from public, anon;
revoke all on function public.accept_assigned_order(uuid) from public, anon;
revoke all on function public.decline_assigned_order(uuid) from public, anon;
revoke all on function public.expire_and_reassign_orders() from public, anon;
revoke all on function public.set_volunteer_availability(text) from public, anon;
revoke all on function public.admin_update_assignment_config(integer) from public, anon;

grant execute on function public.assign_next_order(uuid) to authenticated;
grant execute on function public.accept_assigned_order(uuid) to authenticated;
grant execute on function public.decline_assigned_order(uuid) to authenticated;
grant execute on function public.expire_and_reassign_orders() to authenticated;
grant execute on function public.set_volunteer_availability(text) to authenticated;
grant execute on function public.admin_update_assignment_config(integer) to authenticated;


-- ---------------------------------------------------------------------------
-- 10. Allow removing staff/volunteers safely even if they delivered past orders
-- ---------------------------------------------------------------------------

alter table public.orders
  drop constraint if exists orders_delivered_consistent;

alter table public.orders
  add constraint orders_delivered_consistent check (
    (order_status = 'pending' and delivered_at is null and delivered_by is null)
    or
    (order_status = 'delivered' and delivered_at is not null)
  );

alter table public.orders
  drop constraint if exists orders_delivered_by_fkey;

alter table public.orders
  add constraint orders_delivered_by_fkey
  foreign key (delivered_by) references public.staff_profiles (id) on delete set null;

create or replace function public.admin_remove_staff(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff_id uuid;
begin
  if not public.is_admin() then
    raise exception using errcode = 'P0003', message = 'Only admins can remove staff accounts.';
  end if;
  if p_user_id = auth.uid() then
    raise exception using errcode = 'P0004', message = 'You cannot remove your own account.';
  end if;

  select sp.id into v_staff_id
  from public.staff_profiles sp
  where sp.user_id = p_user_id;

  if v_staff_id is null then
    raise exception using errcode = 'P0004', message = 'That account is not a staff member.';
  end if;

  -- Release any pending orders currently assigned to this volunteer
  update public.orders
  set assigned_to = null,
      assignment_status = 'WAITING',
      assigned_at = null,
      assignment_expires_at = null
  where assigned_to = v_staff_id
    and order_status = 'pending';

  -- Clear delivered_by reference (order & delivered_at remain intact)
  update public.orders
  set delivered_by = null
  where delivered_by = v_staff_id;

  delete from auth.users where id = p_user_id;

  -- Reassign any released pending orders to remaining available volunteers
  perform public.assign_next_order();
end;
$$;

-- ---------------------------------------------------------------------------
-- 10b. Allow admins to delete products anytime (preserving order_items snapshots)
-- ---------------------------------------------------------------------------

alter table public.order_items
  alter column product_id drop not null;

alter table public.order_items
  drop constraint if exists order_items_product_id_fkey;

alter table public.order_items
  add constraint order_items_product_id_fkey
  foreign key (product_id) references public.products (id) on delete set null;

drop policy if exists "products: only admin can delete" on public.products;
create policy "products: only admin can delete"
  on public.products for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 11. Realtime Publication
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'staff_profiles'
  ) then
    alter publication supabase_realtime add table public.staff_profiles;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'order_assignments'
  ) then
    alter publication supabase_realtime add table public.order_assignments;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assignment_config'
  ) then
    alter publication supabase_realtime add table public.assignment_config;
  end if;
end;
$$;

-- Reload PostgREST schema cache so new foreign keys & tables are immediately visible
notify pgrst, 'reload schema';
