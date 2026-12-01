import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const readMig = (name) => readFileSync(path.join(here, '../../supabase/migrations', name), 'utf8')

const PORT = 20000 + Math.floor(Math.random() * 20000)
const DB = 'assign_test'

const STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema if not exists auth;
create schema if not exists extensions;
create schema if not exists storage;
create extension if not exists pgcrypto with schema extensions;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  instance_id uuid,
  aud text default 'authenticated',
  role text default 'authenticated',
  email text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
  confirmation_token text default '',
  recovery_token text default '',
  email_change_token_new text default '',
  email_change text default '',
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  created_at timestamptz,
  updated_at timestamptz,
  confirmation_sent_at timestamptz
);

create table auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_id text not null,
  provider text not null,
  identity_data jsonb,
  last_sign_in_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  unique (user_id, provider)
);

create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

create publication supabase_realtime with (publish = 'insert, update, delete');
`

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  PASS  ${name}`)
  } catch (err) {
    failed++
    console.log(`  FAIL  ${name}\n        ${err.message}`)
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg || 'assertion failed')
}
const eq = (a, b, msg) => {
  if (a !== b) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)
}

async function asUser(pool, userId, role, fn) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    await client.query(`set local role ${role}`)
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId || ''])
    const res = await fn(client)
    await client.query('commit')
    return res
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

const dataDir = path.join(os.tmpdir(), `pg-assign-${process.pid}`)
const postgres = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'pw', port: PORT })

let pool
try {
  await postgres.initialise()
  await postgres.start()
  await postgres.createDatabase(DB)
  pool = new pg.Pool({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'pw', database: DB })

  await pool.query(STUBS)
  await pool.query(readMig('0001_init.sql'))
  await pool.query(readMig('0002_admin_tools.sql'))
  await pool.query(readMig('0003_delete_products.sql'))
  await pool.query(readMig('0004_volunteer_assignment.sql'))
  await pool.query(readMig('0005_staff_phone_and_timer.sql'))

  // Seed admin, participant, product, and 5 volunteers (V1..V5)
  const adminUserId = randomUUID()
  const partUserId = randomUUID()
  await pool.query(`insert into auth.users (id, email) values ($1, 'admin@test.com'), ($2, 'part@test.com')`, [adminUserId, partUserId])
  await pool.query(`insert into public.staff_profiles (user_id, name, role, availability_status) values ($1, 'Admin', 'admin', 'OFFLINE')`, [adminUserId])

  const { rows: [prod] } = await pool.query(`insert into public.products (name, price, available) values ('Chai', 20, true) returning id`)

  const vols = []
  for (let i = 1; i <= 5; i++) {
    const uid = randomUUID()
    await pool.query(`insert into auth.users (id, email) values ($1, $2)`, [uid, `v${i}@test.com`])
    const { rows: [sp] } = await pool.query(
      `insert into public.staff_profiles (user_id, name, role, availability_status, created_at)
       values ($1, $2, 'volunteer', 'AVAILABLE', now() + ($3 || ' milliseconds')::interval)
       returning *`,
      [uid, `V${i}`, i * 10],
    )
    vols.push(sp)
  }

  const placeOrder = async (team = 'TEAM1') => {
    const res = await asUser(pool, partUserId, 'authenticated', (c) =>
      c.query(`select * from public.create_order($1, $2, 'Leader', 'T-1', '9876543210', 'upi', $3::jsonb)`, [
        randomUUID(),
        team,
        JSON.stringify([{ product_id: prod.id, quantity: 1 }]),
      ]),
    )
    const { rows: [fresh] } = await pool.query(`select * from public.orders where id = $1`, [res.rows[0].id])
    return fresh
  }

  const resetAll = async () => {
    await pool.query(`delete from public.order_assignments`)
    await pool.query(`delete from public.orders`)
    await pool.query(`update public.staff_profiles set availability_status = 'AVAILABLE' where role = 'volunteer'`)
    await pool.query(`update public.assignment_config set next_volunteer_index = 0, accept_timeout_seconds = 20 where id = 1`)
  }

  console.log('\nRunning 10 Volunteer Assignment System Tests:\n')

  await test('TEST 1 — Normal Assignment: O1 -> V1', async () => {
    await resetAll()
    const o1 = await placeOrder('T1')
    eq(o1.assigned_to, vols[0].id, 'O1 assigned_to')
    eq(o1.assignment_status, 'ASSIGNED', 'O1 status')
  })

  await test('TEST 2 — Sequential Assignment: O1..O5 -> V1..V5', async () => {
    await resetAll()
    for (let i = 0; i < 5; i++) {
      const o = await placeOrder(`T${i + 1}`)
      eq(o.assigned_to, vols[i].id, `O${i + 1} assigned_to V${i + 1}`)
    }
  })

  await test('TEST 3 — Rotation Wrap: O6 -> V1 after V1..V5 deliver', async () => {
    await resetAll()
    const orders = []
    for (let i = 0; i < 5; i++) orders.push(await placeOrder(`T${i + 1}`))
    // V1 accepts & delivers O1 so V1 is AVAILABLE again
    await asUser(pool, vols[0].user_id, 'authenticated', async (c) => {
      await c.query(`select public.accept_assigned_order($1)`, [orders[0].id])
      await c.query(`select public.mark_order_delivered($1, $2)`, [orders[0].id, 'T1'])
    })
    const o6 = await placeOrder('T6')
    eq(o6.assigned_to, vols[0].id, 'O6 wraps back to V1')
  })

  await test('TEST 4 — Volunteer Timeout: V2 times out -> O7 moves to V3', async () => {
    await resetAll()
    // Advance pointer so next is V2 (index 1)
    await pool.query(`update public.assignment_config set next_volunteer_index = 1 where id = 1`)
    const o7 = await placeOrder('T7')
    eq(o7.assigned_to, vols[1].id, 'O7 initially assigned to V2')

    // Force expiry
    await pool.query(`update public.orders set assignment_expires_at = now() - interval '1 second' where id = $1`, [o7.id])
    await asUser(pool, vols[2].user_id, 'authenticated', (c) => c.query(`select public.expire_and_reassign_orders()`))

    const { rows: [updated] } = await pool.query(`select * from public.orders where id = $1`, [o7.id])
    eq(updated.assigned_to, vols[2].id, 'O7 reassigned to V3 after timeout')
  })

  await test('TEST 5 — Volunteer Declines: V4 declines -> O8 moves to V5', async () => {
    await resetAll()
    await pool.query(`update public.assignment_config set next_volunteer_index = 3 where id = 1`)
    const o8 = await placeOrder('T8')
    eq(o8.assigned_to, vols[3].id, 'O8 initially assigned to V4')

    await asUser(pool, vols[3].user_id, 'authenticated', (c) => c.query(`select public.decline_assigned_order($1)`, [o8.id]))

    const { rows: [updated] } = await pool.query(`select * from public.orders where id = $1`, [o8.id])
    eq(updated.assigned_to, vols[4].id, 'O8 reassigned to V5 after V4 declined')
  })

  await test('TEST 6 — Offline Volunteer: V1 OFFLINE -> skips V1, assigns V2', async () => {
    await resetAll()
    await asUser(pool, vols[0].user_id, 'authenticated', (c) => c.query(`select public.set_volunteer_availability('OFFLINE')`))
    const o = await placeOrder('T_OFF')
    eq(o.assigned_to, vols[1].id, 'Skips offline V1 and assigns V2')
  })

  await test('TEST 7 — LIFO Queue Priority: newest waiting order assigned first', async () => {
    await resetAll()
    // Make all volunteers OFFLINE so orders queue up in WAITING
    await pool.query(`update public.staff_profiles set availability_status = 'OFFLINE' where role = 'volunteer'`)
    const base = Date.now()
    const inserted = []
    for (let i = 1; i <= 4; i++) {
      const { rows: [o] } = await pool.query(
        `insert into public.orders (order_number, client_request_id, participant_user_id, team_id, leader_name, table_number, phone, total_amount, payment_method, created_at)
         values ($1, $2, $3, $4, 'L', 'T-1', '9876543210', 20, 'cash', $5)
         returning *`,
        [`${100 + i}`, randomUUID(), partUserId, `T${100 + i}`, new Date(base + i * 60000).toISOString()],
      )
      inserted.push(o)
    }
    // V1 comes AVAILABLE -> should get newest (104), NOT oldest (101)
    await asUser(pool, vols[0].user_id, 'authenticated', (c) => c.query(`select public.set_volunteer_availability('AVAILABLE')`))
    const { rows: [v1Order] } = await pool.query(`select * from public.orders where assigned_to = $1`, [vols[0].id])
    eq(v1Order.order_number, '104', 'Newest order 104 assigned first (LIFO)')

    // V2 comes AVAILABLE -> should get 103
    await asUser(pool, vols[1].user_id, 'authenticated', (c) => c.query(`select public.set_volunteer_availability('AVAILABLE')`))
    const { rows: [v2Order] } = await pool.query(`select * from public.orders where assigned_to = $1`, [vols[1].id])
    eq(v2Order.order_number, '103', 'Next newest order 103 assigned second (LIFO)')
  })

  await test('TEST 8 — Concurrency / No Duplicate Assignment: parallel assign_next_order()', async () => {
    await resetAll()
    await pool.query(`update public.staff_profiles set availability_status = 'OFFLINE' where role = 'volunteer'`)
    const { rows: [waiting] } = await pool.query(
      `insert into public.orders (order_number, client_request_id, participant_user_id, team_id, leader_name, table_number, phone, total_amount, payment_method)
       values ('901', $1, $2, 'T901', 'L', 'T-9', '9876543210', 20, 'upi') returning *`,
      [randomUUID(), partUserId],
    )
    await pool.query(`update public.staff_profiles set availability_status = 'AVAILABLE' where role = 'volunteer'`)

    // Fire 5 concurrent assignment calls simultaneously
    await Promise.all(
      vols.map((v) => asUser(pool, v.user_id, 'authenticated', (c) => c.query(`select public.expire_and_reassign_orders()`))),
    )
    const { rows: hist } = await pool.query(`select * from public.order_assignments where order_id = $1`, [waiting.id])
    eq(hist.length, 1, 'Exactly 1 assignment history record created under concurrency')
  })

  await test('TEST 9 — Delivery & RLS Isolation: V2 delivers -> V2 AVAILABLE, V1 cannot see V2 order', async () => {
    await resetAll()
    await pool.query(`update public.assignment_config set next_volunteer_index = 1 where id = 1`)
    const o = await placeOrder('TEAM_DEL')
    eq(o.assigned_to, vols[1].id, 'Assigned to V2')

    // V1 cannot see V2's order via RLS
    const v1See = await asUser(pool, vols[0].user_id, 'authenticated', (c) =>
      c.query(`select * from public.orders where id = $1`, [o.id]),
    )
    eq(v1See.rows.length, 0, 'V1 sees 0 rows for V2 order (RLS enforced)')

    // V2 accepts & delivers
    await asUser(pool, vols[1].user_id, 'authenticated', async (c) => {
      await c.query(`select public.accept_assigned_order($1)`, [o.id])
      await c.query(`select public.mark_order_delivered($1, 'TEAM_DEL')`, [o.id])
    })

    const { rows: [doneOrder] } = await pool.query(`select * from public.orders where id = $1`, [o.id])
    const { rows: [v2Prof] } = await pool.query(`select * from public.staff_profiles where id = $1`, [vols[1].id])
    eq(doneOrder.order_status, 'delivered', 'Order delivered')
    eq(doneOrder.assignment_status, 'COMPLETED', 'Assignment completed')
    eq(v2Prof.availability_status, 'AVAILABLE', 'V2 returns to AVAILABLE')
  })

  await test('TEST 10 — Browser Crash Recovery: expired order returns to WAITING -> next volunteer', async () => {
    await resetAll()
    const o = await placeOrder('TEAM_CRASH')
    eq(o.assigned_to, vols[0].id, 'Assigned to V1')
    // Simulate V1 closing browser and 20s passing
    await pool.query(`update public.orders set assignment_expires_at = now() - interval '5 seconds' where id = $1`, [o.id])
    // Admin or another volunteer runs recovery
    await asUser(pool, adminUserId, 'authenticated', (c) => c.query(`select public.expire_and_reassign_orders()`))
    const { rows: [recovered] } = await pool.query(`select * from public.orders where id = $1`, [o.id])
    eq(recovered.assigned_to, vols[1].id, 'Recovered and reassigned to V2')
  })

  await test('TEST 11 — Staff Phone & Participant Volunteer Contact RLS', async () => {
    await resetAll()
    // Admin creates V6 with mandatory phone number
    const { rows: [v6] } = await asUser(pool, adminUserId, 'authenticated', (c) =>
      c.query(`select * from public.admin_create_staff_user('v6@test.com', 'Pass1234!', 'V6 Runner', 'volunteer', '9988776655')`),
    )
    eq(v6.phone, '9988776655', 'V6 phone saved')
    await pool.query(`update public.staff_profiles set availability_status = 'OFFLINE' where role = 'volunteer' and id <> $1`, [v6.id])
    await pool.query(`update public.staff_profiles set availability_status = 'AVAILABLE' where id = $1`, [v6.id])

    const o = await placeOrder('TEAM_PH')
    eq(o.assigned_to, v6.id, 'Order assigned to V6')

    // Participant can read ONLY V6's phone, not V1's phone
    const seen = await asUser(pool, partUserId, 'authenticated', (c) =>
      c.query(`select id, name, phone from public.staff_profiles`),
    )
    assert(seen.rows.some((r) => r.id === v6.id && r.phone === '9988776655'), 'Participant sees assigned volunteer phone')
    assert(!seen.rows.some((r) => r.id === vols[0].id), 'Participant cannot see unassigned volunteer profile')
  })

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`)
  process.exitCode = failed > 0 ? 1 : 0
} finally {
  if (pool) await pool.end()
  await postgres.stop().catch(() => {})
}
