/**
 * Runs supabase/migrations/0001_init.sql against a real PostgreSQL cluster and
 * verifies schema, RLS, RPC functions and the stock-toggle race.
 *
 * Stand-ins for Supabase-specific pieces (auth.uid(), auth.users, the realtime
 * publication) are created first so the migration runs unmodified.
 *
 *   npm install && npm run check
 */
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { pathToFileURL } from 'node:url'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const here = path.dirname(fileURLToPath(import.meta.url))
const MIGRATION = readFileSync(path.join(here, '../../supabase/migrations/0001_init.sql'), 'utf8')
// A fresh port per run so a crashed earlier run can never block this one.
const PORT = 20000 + Math.floor(Math.random() * 20000)
const DB = 'check'

// Supabase stand-ins ---------------------------------------------------------
const STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema if not exists auth;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  aud text default 'authenticated',
  role text default 'authenticated',
  email text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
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

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid;
$$;

create publication supabase_realtime with (publish = 'insert, update, delete');
`

// Tiny assertion helpers -----------------------------------------------------
let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  PASS  ${name}`)
  } catch (error) {
    failed++
    console.log(`  FAIL  ${name}\n        ${String(error.message).split('\n').join('\n        ')}`)
  }
}
const assert = (condition, message) => {
  if (!condition) throw new Error(message || 'assertion failed')
}
const eq = (actual, expected, message) => {
  if (actual !== expected) throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}
/** Expects a query to fail and returns its SQLSTATE. */
async function errorCode(client, text, params) {
  try {
    await client.query(text, params)
  } catch (error) {
    return error.code
  }
  throw new Error(`query was expected to fail but succeeded: ${text.slice(0, 60)}`)
}
/**
 * RLS has no UPDATE/DELETE policies for these tables, so a blocked write is a
 * silent no-op (the rows are simply invisible to the command) rather than an
 * error. Asserts that nothing was changed.
 */
async function noRows(client, text, params, label) {
  const result = await client.query(text, params)
  if (result.rowCount !== 0) {
    throw new Error(`${label}: expected 0 rows affected, got ${result.rowCount}`)
  }
}

const open = async () => {
  const client = new pg.Client({ port: PORT, user: 'postgres', password: 'password', database: DB })
  // A reset connection must not crash the process; the pending query rejects.
  client.on('error', () => {})
  await client.connect()
  return client
}
/** A connection acting as `role` with the given user id in the JWT. */
const sessionAs = async (role, userId) => {
  const client = await open()
  await client.query(`set role ${role}`)
  if (userId) {
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [
      JSON.stringify({ sub: userId, role }),
    ])
  }
  return client
}

const item = (productId, quantity) => ({ product_id: productId, quantity })
const ORDER_ARGS = (requestId, user, items, payment = 'cash', table = 'T-24') => [
  requestId,
  'team123',
  'Jane Doe',
  table,
  '9876543210',
  payment,
  JSON.stringify(items),
]

async function main() {
  console.log('Starting throwaway PostgreSQL cluster…')
  const embedded = new EmbeddedPostgres({
    databaseDir: path.join(os.tmpdir(), `hackathon-db-check-${process.pid}`),
    port: PORT,
    user: 'postgres',
    password: 'password',
    persistent: false,
    onLog: () => {},
    onError: (message) => console.error('[postgres]', message),
  })
  await embedded.initialise()
  await embedded.start()
  await embedded.createDatabase(DB)

  try {
    const admin0 = await open() // superuser / SQL Editor
    const { rows: versionRows } = await admin0.query('show server_version')
    console.log(`PostgreSQL ${versionRows[0].server_version} ready.\n`)
    await admin0.query(STUBS)

    console.log('Applying supabase/migrations/0001_init.sql')
    await admin0.query(MIGRATION)
    console.log('Migration applied.\n')

    const ids = {
      admin: randomUUID(),
      volunteer1: randomUUID(),
      volunteer2: randomUUID(),
      participantA: randomUUID(),
      participantB: randomUUID(),
    }
    // Participants are anonymous auth users with no staff profile.
    for (const id of [ids.participantA, ids.participantB]) {
      await admin0.query('insert into auth.users (id) values ($1)', [id])
    }

    let products = {}
    const orders = {}
    let volunteer1ProfileId
    let volunteer2ProfileId

    console.log('Staff setup')
    await test('create_staff_user creates auth user, identity and profile', async () => {
      for (const [key, email, name, role] of [
        ['admin', 'admin@hack.test', 'Ada Admin', 'admin'],
        ['volunteer1', 'v1@hack.test', 'V-01', 'volunteer'],
        ['volunteer2', 'v2@hack.test', 'V-02', 'volunteer'],
      ]) {
        const { rows } = await admin0.query('select * from public.create_staff_user($1, $2, $3, $4)', [
          email,
          'correct-horse-battery',
          name,
          role,
        ])
        eq(rows[0].role, role, `${key} role`)
        ids[key] = rows[0].user_id
        if (key === 'volunteer1') volunteer1ProfileId = rows[0].id
        if (key === 'volunteer2') volunteer2ProfileId = rows[0].id

        const user = await admin0.query('select email, encrypted_password from auth.users where id = $1', [rows[0].user_id])
        assert(/^\$2[aby]\$/.test(user.rows[0].encrypted_password.trim()), 'password should be a bcrypt hash')
        const identity = await admin0.query("select count(*)::int as n from auth.identities where user_id = $1 and provider = 'email'", [
          rows[0].user_id,
        ])
        eq(identity.rows[0].n, 1, 'identity row')
      }
    })

    await test('create_staff_user rejects bad input and duplicate email', async () => {
      eq(await errorCode(admin0, 'select public.create_staff_user($1,$2,$3,$4)', ['x', 'longenough', 'N', 'admin']), 'P0001', 'invalid email')
      eq(await errorCode(admin0, 'select public.create_staff_user($1,$2,$3,$4)', ['a@b.co', 'short', 'N', 'admin']), 'P0001', 'short password')
      eq(await errorCode(admin0, 'select public.create_staff_user($1,$2,$3,$4)', ['a@b.co', 'longenough', 'N', 'superadmin']), 'P0001', 'bad role')
      eq(await errorCode(admin0, 'select public.create_staff_user($1,$2,$3,$4)', ['admin@hack.test', 'longenough', 'N', 'admin']), 'P0001', 'duplicate email')
    })

    await test('upsert_staff_profile registers / changes an existing auth user', async () => {
      const temp = randomUUID()
      await admin0.query('insert into auth.users (id) values ($1)', [temp])
      const first = await admin0.query('select * from public.upsert_staff_profile($1, $2, $3)', [temp, 'Temp', 'volunteer'])
      eq(first.rows[0].role, 'volunteer', 'first role')
      const second = await admin0.query('select * from public.upsert_staff_profile($1, $2, $3)', [temp, 'Temp', 'admin'])
      eq(second.rows[0].role, 'admin', 'role changed')
      eq(second.rows[0].id, first.rows[0].id, 'same profile row')
    })

    console.log('\nRow Level Security')
    const admin = await sessionAs('authenticated', ids.admin)
    const volunteer1 = await sessionAs('authenticated', ids.volunteer1)
    const volunteer2 = await sessionAs('authenticated', ids.volunteer2)
    const participantA = await sessionAs('authenticated', ids.participantA)
    const participantB = await sessionAs('authenticated', ids.participantB)
    const anon = await sessionAs('anon')

    const INSERT_PRODUCT = 'insert into public.products (name, description, price) values ($1, $2, $3) returning id'
    for (const [name, description, price] of [
      ['Sandwich', 'Fresh veg sandwich', 40],
      ['French Fries', 'Crispy fries', 50],
      ['Cold Drink', 'Chilled', 30],
    ]) {
      const { rows } = await admin.query(INSERT_PRODUCT, [name, description, price])
      products[name] = rows[0].id
    }

    await test('admin can insert and update products', async () => {
      const { rows } = await admin.query("update public.products set available = false where name = 'French Fries' returning available")
      eq(rows.length, 1, 'one row updated')
      eq(rows[0].available, false, 'now unavailable')
      const back = await admin.query("update public.products set available = true where name = 'French Fries' returning available")
      eq(back.rows[0].available, true, 'available again')
    })

    await test('updated_at changes when a product is updated', async () => {
      const before = await admin.query("select extract(epoch from updated_at)::bigint as t from public.products where name = 'Sandwich'")
      await new Promise((resolve) => setTimeout(resolve, 1100))
      await admin.query("update public.products set description = 'Fresh veg sandwich' where name = 'Sandwich'")
      const after = await admin.query("select extract(epoch from updated_at)::bigint as t from public.products where name = 'Sandwich'")
      assert(after.rows[0].t > before.rows[0].t, 'updated_at should move forward')
    })

    await test('participants and volunteers can read products', async () => {
      for (const client of [participantA, volunteer1]) {
        const { rows } = await client.query('select count(*)::int as n from public.products')
        eq(rows[0].n, 3, 'sees all three products')
      }
    })

    await test('participants and volunteers cannot change products', async () => {
      for (const client of [participantA, volunteer1]) {
        eq(await errorCode(client, INSERT_PRODUCT, ['Hack', 'x', 1]), '42501', 'insert blocked')
        await noRows(client, "update public.products set available = false where name = 'Sandwich'", [], 'update blocked')
        await noRows(client, "delete from public.products where name = 'Sandwich'", [], 'delete blocked')
      }
      const untouched = await admin0.query(
        "select count(*)::int as n from public.products where available and name in ('Sandwich', 'French Fries', 'Cold Drink')",
      )
      eq(untouched.rows[0].n, 3, 'availability untouched in the database')
    })

    await test('the anon role has no access at all', async () => {
      eq(await errorCode(anon, 'select * from public.products'), '42501', 'select blocked')
      eq(await errorCode(anon, 'select public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(randomUUID(), null, [])), '42501', 'create_order blocked')
      eq(await errorCode(anon, 'select public.mark_order_delivered($1)', [randomUUID()]), '42501', 'mark_order_delivered blocked')
    })

    await test('staff setup functions cannot be called from a browser session', async () => {
      for (const client of [participantA, volunteer1, admin]) {
        eq(await errorCode(client, 'select public.upsert_staff_profile($1, $2, $3)', [ids.participantA, 'Me', 'admin']), '42501', 'upsert_staff_profile blocked')
        eq(await errorCode(client, 'select public.create_staff_user($1,$2,$3,$4)', ['evil@hack.test', 'longenough', 'Me', 'admin']), '42501', 'create_staff_user blocked')
      }
    })

    await test('participants cannot see staff data', async () => {
      const { rows } = await participantA.query('select count(*)::int as n from public.staff_profiles')
      eq(rows[0].n, 0, 'no staff profiles visible')
    })

    await test('volunteers cannot escalate their role', async () => {
      await noRows(volunteer1, "update public.staff_profiles set role = 'admin' where user_id = $1", [ids.volunteer1], 'role change blocked')
      eq(await errorCode(volunteer1, "insert into public.staff_profiles (user_id, name, role) values ($1, 'Me', 'admin')", [ids.volunteer1]), '42501', 'insert blocked')
      const role = await admin0.query('select role from public.staff_profiles where user_id = $1', [ids.volunteer1])
      eq(role.rows[0].role, 'volunteer', 'role unchanged in the database')
    })

    console.log('\nOrder creation')
    const createOrder = (client, requestId, items, payment, table) =>
      client.query('select * from public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(requestId, null, items, payment, table))

    await test('participant places a real order; prices and total come from the database', async () => {
      const { rows } = await createOrder(participantA, randomUUID(), [item(products.Sandwich, 1), item(products['Cold Drink'], 2)], 'cash')
      const order = rows[0]
      orders.first = order
      eq(order.order_number, '1001', 'order number')
      eq(String(order.total_amount), '100.00', 'total = 40 + 2×30')
      eq(order.payment_method, 'cash', 'payment method')
      eq(order.payment_status, 'unpaid', 'nothing is reported as paid')
      eq(order.order_status, 'pending', 'starts pending')
      eq(order.team_id, 'TEAM123', 'team id normalised')
      eq(order.table_number, 'T-24', 'table number')
      eq(order.delivered_at, null, 'not delivered yet')

      const lines = await admin0.query('select product_name, price, quantity from public.order_items where order_id = $1 order by product_name', [order.id])
      eq(lines.rows.length, 2, 'two order items')
      eq(lines.rows[0].product_name, 'Cold Drink', 'item name snapshot')
      eq(String(lines.rows[0].price), '30.00', 'item price snapshot')
      eq(lines.rows[0].quantity, 2, 'item quantity')
    })

    await test('a client-supplied price is ignored', async () => {
      const sneaky = [{ product_id: products.Sandwich, quantity: 1, price: 1, total_amount: 1 }]
      const { rows } = await createOrder(participantA, randomUUID(), sneaky, 'upi')
      eq(String(rows[0].total_amount), '40.00', 'total still the database price')
    })

    await test('invalid orders are rejected server-side', async () => {
      const cases = [
        ['empty cart', []],
        ['zero quantity', [item(products.Sandwich, 0)]],
        ['negative quantity', [item(products.Sandwich, -3)]],
        ['quantity too large', [item(products.Sandwich, 51)]],
        ['fractional quantity', [{ product_id: products.Sandwich, quantity: 1.5 }]],
        ['unknown product', [item(randomUUID(), 1)]],
        ['malformed product id', [{ product_id: 'nope', quantity: 1 }]],
        ['duplicate lines', [item(products.Sandwich, 1), item(products.Sandwich, 2)]],
      ]
      for (const [label, items] of cases) {
        eq(await errorCode(participantA, 'select public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(randomUUID(), null, items)), 'P0004', label)
      }
      eq(await errorCode(participantA, 'select public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(randomUUID(), null, [item(products.Sandwich, 1)], 'card')), 'P0004', 'unknown payment method')
      eq(await errorCode(participantA, "select public.create_order($1,'','J','T-1','9876543210','cash',$2)", [randomUUID(), JSON.stringify([item(products.Sandwich, 1)])]), 'P0004', 'missing team id')
      eq(await errorCode(participantA, "select public.create_order($1,'T','J','','9876543210','cash',$2)", [randomUUID(), JSON.stringify([item(products.Sandwich, 1)])]), 'P0004', 'missing table')
      eq(await errorCode(participantA, "select public.create_order($1,'T','J','T-1','12345','cash',$2)", [randomUUID(), JSON.stringify([item(products.Sandwich, 1)])]), 'P0004', 'bad phone')
      eq(await errorCode(participantA, 'select public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(null, null, [item(products.Sandwich, 1)])), 'P0004', 'missing request id')
    })

    await test('participants cannot write orders or order items directly', async () => {
      eq(await errorCode(participantA, "insert into public.orders (order_number, client_request_id, participant_user_id, team_id, leader_name, table_number, phone, total_amount, payment_method) values ('x', $1, $2, 'T', 'J', 'T-1', '9876543210', 1, 'cash')", [randomUUID(), ids.participantA]), '42501', 'insert blocked')
      await noRows(participantA, 'update public.orders set total_amount = 0', [], 'update blocked')
      await noRows(participantA, "update public.orders set order_status = 'delivered' where id = $1", [orders.first.id], 'cannot mark own order delivered')
      eq(await errorCode(participantA, "insert into public.order_items (order_id, product_id, product_name, price, quantity) values ($1, $2, 'x', 0, 1)", [orders.first.id, products.Sandwich]), '42501', 'order_items insert blocked')
      const unmodified = await admin0.query('select count(*)::int as n from public.orders where total_amount = 0 or order_status <> \'pending\' and delivered_at is null')
      eq(unmodified.rows[0].n, 0, 'no order was modified')
    })

    await test('duplicate submissions create exactly one order (idempotent)', async () => {
      const requestId = randomUUID()
      const before = await admin0.query('select count(*)::int as n from public.orders')
      // sequential retry, as after a lost response
      const first = await createOrder(participantA, requestId, [item(products['French Fries'], 2)], 'upi')
      const retry = await createOrder(participantA, requestId, [item(products['French Fries'], 2)], 'upi')
      eq(retry.rows[0].id, first.rows[0].id, 'retry returns the same order')
      // two truly concurrent requests
      const raceId = randomUUID()
      const [a, b] = await Promise.all([
        participantA.query('select * from public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(raceId, null, [item(products['Cold Drink'], 1)])),
        participantA.query('select * from public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(raceId, null, [item(products['Cold Drink'], 1)])),
      ])
      eq(a.rows[0].id, b.rows[0].id, 'concurrent duplicates resolve to one order')
      const after = await admin0.query('select count(*)::int as n from public.orders')
      eq(after.rows[0].n, before.rows[0].n + 2, 'only two new orders in total')
      orders.fries = first.rows[0]
    })

    console.log('\nOrder visibility')
    await test('a participant sees only their own orders', async () => {
      const own = await participantA.query('select count(*)::int as n from public.orders where participant_user_id = $1', [ids.participantA])
      assert(own.rows[0].n >= 2, 'sees own orders')
      const all = await participantA.query('select count(*)::int as n from public.orders')
      eq(all.rows[0].n, own.rows[0].n, 'cannot see anyone else’s')
      const other = await participantB.query('select count(*)::int as n from public.orders')
      eq(other.rows[0].n, 0, 'participant B sees none')
      const otherItems = await participantB.query('select count(*)::int as n from public.order_items where order_id = $1', [orders.first.id])
      eq(otherItems.rows[0].n, 0, 'participant B cannot see the items')
    })

    await test('the order owner can read the items', async () => {
      const items = await participantA.query('select count(*)::int as n from public.order_items where order_id = $1', [orders.first.id])
      eq(items.rows[0].n, 2, 'two items visible')
    })

    await test('volunteers see all pending orders', async () => {
      const { rows } = await volunteer1.query("select count(*)::int as n from public.orders where order_status = 'pending'")
      assert(rows[0].n >= 4, `expected several pending orders, saw ${rows[0].n}`)
    })

    await test('participants cannot call staff functions', async () => {
      eq(await errorCode(participantA, 'select public.mark_order_delivered($1)', [orders.first.id]), 'P0003', 'mark delivered blocked')
      eq(await errorCode(participantA, 'select public.get_dashboard_stats()'), 'P0003', 'stats blocked')
    })

    console.log('\nDelivery')
    await test('volunteer marks an order delivered', async () => {
      const { rows } = await volunteer1.query('select * from public.mark_order_delivered($1)', [orders.first.id])
      eq(rows[0].order_status, 'delivered', 'status')
      assert(rows[0].delivered_at instanceof Date, 'delivered_at saved')
      eq(rows[0].delivered_by, volunteer1ProfileId, 'delivered_by saved')
    })

    await test('the participant sees DELIVERED', async () => {
      const { rows } = await participantA.query('select order_status from public.orders where id = $1', [orders.first.id])
      eq(rows[0].order_status, 'delivered', 'participant sees delivered')
    })

    await test('a second swipe does not overwrite the delivery (no duplicate)', async () => {
      const before = await admin0.query('select delivered_at, delivered_by from public.orders where id = $1', [orders.first.id])
      await new Promise((resolve) => setTimeout(resolve, 1100))
      const { rows } = await volunteer2.query('select * from public.mark_order_delivered($1)', [orders.first.id])
      eq(rows[0].order_status, 'delivered', 'still delivered')
      const after = await admin0.query('select delivered_at, delivered_by from public.orders where id = $1', [orders.first.id])
      eq(String(after.rows[0].delivered_at), String(before.rows[0].delivered_at), 'delivered_at unchanged')
      eq(after.rows[0].delivered_by, volunteer1ProfileId, 'delivered_by unchanged')
    })

    await test('two volunteers swiping at the same time deliver once', async () => {
      const { rows } = await createOrder(participantA, randomUUID(), [item(products['Cold Drink'], 1)], 'cash', 'T-31')
      const target = rows[0]
      const results = await Promise.all([
        volunteer1.query('select delivered_by as by from public.mark_order_delivered($1)', [target.id]),
        volunteer2.query('select delivered_by as by from public.mark_order_delivered($1)', [target.id]),
      ])
      const credited = new Set(results.map((result) => result.rows[0].by))
      eq(credited.size, 1, 'exactly one volunteer is credited')
    })

    await test('marking an unknown order fails', async () => {
      eq(await errorCode(volunteer1, 'select public.mark_order_delivered($1)', [randomUUID()]), 'P0006', 'not found')
    })

    console.log('\nOut-of-stock behaviour')
    let sandwichOrder
    await test('participant orders a Sandwich while it is available', async () => {
      const { rows } = await createOrder(participantA, randomUUID(), [item(products.Sandwich, 1)], 'upi', 'T-11')
      sandwichOrder = rows[0]
      eq(sandwichOrder.order_status, 'pending', 'order accepted')
    })

    await test('admin makes Sandwich OUT OF STOCK with one update', async () => {
      const { rows } = await admin.query("update public.products set available = false where id = $1 returning available", [products.Sandwich])
      eq(rows[0].available, false, 'available = false')
    })

    await test('a new order containing it is refused at the database', async () => {
      eq(await errorCode(participantA, 'select public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(randomUUID(), null, [item(products.Sandwich, 1)])), 'P0005', 'refused')
      eq(
        await errorCode(participantA, 'select public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(randomUUID(), null, [item(products.Sandwich, 1), item(products['Cold Drink'], 1)])),
        'P0005',
        'mixed cart refused',
      )
    })

    await test('the error names the product that went out of stock', async () => {
      let message = ''
      try {
        await createOrder(participantA, randomUUID(), [item(products.Sandwich, 1)])
      } catch (error) {
        message = error.message
      }
      assert(message.includes('Sandwich'), `message should name Sandwich: ${message}`)
    })

    await test('other products can still be ordered', async () => {
      const { rows } = await createOrder(participantA, randomUUID(), [item(products['Cold Drink'], 1)], 'cash', 'T-12')
      eq(rows[0].order_status, 'pending', 'accepted')
    })

    await test('existing orders are not modified by the stock change', async () => {
      const order = await admin0.query('select order_status from public.orders where id = $1', [sandwichOrder.id])
      eq(order.rows[0].order_status, 'pending', 'order untouched')
      const lines = await admin0.query('select product_name, price, quantity from public.order_items where order_id = $1', [sandwichOrder.id])
      eq(lines.rows.length, 1, 'item still there')
      eq(lines.rows[0].product_name, 'Sandwich', 'item name')
      eq(String(lines.rows[0].price), '40.00', 'item price')
    })

    await test('admin makes Sandwich AVAILABLE again; it can be ordered again', async () => {
      const { rows } = await admin.query("update public.products set available = true where id = $1 returning available", [products.Sandwich])
      eq(rows[0].available, true, 'available = true')
      const order = await createOrder(participantA, randomUUID(), [item(products.Sandwich, 1)], 'cash', 'T-13')
      eq(order.rows[0].order_status, 'pending', 'order accepted again')
    })

    await test('RACE: toggle commits while an order for the same product is being placed', async () => {
      // Re-use Sandwich: make sure it is available, then race a toggle against an order.
      const blocker = await open() // superuser connection used only to hold a transaction open
      await blocker.query('begin')
      await blocker.query('update public.products set available = false where id = $1', [products.Sandwich])

      // The order must wait for the toggle to commit, then be refused.
      const attempt = participantA.query('select * from public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(randomUUID(), null, [item(products.Sandwich, 1)]))
      await new Promise((resolve) => setTimeout(resolve, 700))
      await blocker.query('commit')

      let code = null
      try {
        await attempt
      } catch (error) {
        code = error.code
      }
      eq(code, 'P0005', 'order refused after the toggle committed first')
      await blocker.end()
    })

    await test('RACE: order locks the product first; the toggle waits, then applies', async () => {
      await admin.query('update public.products set available = true where id = $1', [products.Sandwich])
      // A participant places an order inside an open transaction.
      const holder = await sessionAs('authenticated', ids.participantA)
      await holder.query('begin')
      const placed = await holder.query('select * from public.create_order($1,$2,$3,$4,$5,$6,$7)', ORDER_ARGS(randomUUID(), null, [item(products.Sandwich, 1)]))
      const lockedOrder = placed.rows[0]
      // Transaction is still open: the row lock is held.
      const toggleClient = await open()
      await toggleClient.query('set statement_timeout = 700')
      eq(await errorCode(toggleClient, 'update public.products set available = false where id = $1', [products.Sandwich]), '57014', 'toggle had to wait')
      await holder.query('commit')
      const toggled = await toggleClient.query('update public.products set available = false where id = $1 returning available', [products.Sandwich])
      eq(toggled.rows[0].available, false, 'toggle applies after the order commits')
      const check = await admin0.query('select order_status from public.orders where id = $1', [lockedOrder.id])
      eq(check.rows[0].order_status, 'pending', 'the order that won the race exists')
      await holder.end()
      await toggleClient.end()
      await admin.query('update public.products set available = true where id = $1', [products.Sandwich])
    })

    console.log('\nStatistics and Realtime')
    await test('dashboard stats are computed from real rows', async () => {
      const { rows } = await admin.query('select public.get_dashboard_stats() as s')
      const stats = rows[0].s
      const truth = await admin0.query(
        `select count(*)::int as total,
                count(*) filter (where order_status = 'delivered')::int as delivered,
                count(*) filter (where order_status = 'pending')::int as pending,
                coalesce(sum(total_amount), 0) as sales,
                coalesce(sum(total_amount) filter (where payment_method = 'cash'), 0) as cash,
                coalesce(sum(total_amount) filter (where payment_method = 'upi'), 0) as upi
         from public.orders`,
      )
      const t = truth.rows[0]
      eq(Number(stats.total_orders), t.total, 'total orders')
      eq(Number(stats.delivered), t.delivered, 'delivered')
      eq(Number(stats.pending), t.pending, 'pending')
      eq(Number(stats.total_sales), Number(t.sales), 'total sales')
      eq(Number(stats.cash_sales), Number(t.cash), 'cash sales')
      eq(Number(stats.upi_sales), Number(t.upi), 'upi sales')
      assert(Number(stats.total_orders) >= 5, 'several orders exist')
    })

    await test('stats are not readable by non-staff', async () => {
      eq(await errorCode(participantB, 'select public.get_dashboard_stats()'), 'P0003', 'participant blocked')
    })

    await test('volunteers can read staff profiles (to show who delivered)', async () => {
      const { rows } = await volunteer1.query('select name, role from public.staff_profiles order by name')
      assert(rows.length >= 3, 'sees the team')
    })

    await test('orders and products are published to Realtime', async () => {
      const { rows } = await admin0.query(
        "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by tablename",
      )
      eq(rows.map((row) => row.tablename).join(','), 'orders,products', 'publication contents')
    })

    await test('order numbers are sequential and unique', async () => {
      const { rows } = await admin0.query('select order_number from public.orders order by order_number')
      eq(new Set(rows.map((row) => row.order_number)).size, rows.length, 'unique')
      for (let index = 1; index < rows.length; index++) {
        assert(Number(rows[index].order_number) > Number(rows[index - 1].order_number), 'ascending')
      }
    })

    await test('every order is internally consistent', async () => {
      const { rows } = await admin0.query(
        `select count(*)::int as n from public.orders o
         where o.order_status = 'delivered' and (o.delivered_at is null or o.delivered_by is null)
            or o.order_status = 'pending' and (o.delivered_at is not null or o.delivered_by is not null)`,
      )
      eq(rows[0].n, 0, 'status matches delivery columns')
      const totals = await admin0.query(
        `select count(*)::int as n from public.orders o
         where o.total_amount <> (select coalesce(sum(price * quantity), 0) from public.order_items i where i.order_id = o.id)`,
      )
      eq(totals.rows[0].n, 0, 'order totals equal the sum of their items')
    })

    console.log('\nRe-running the migration (idempotency)')
    await test('the migration can be applied twice without errors or data loss', async () => {
      const before = await admin0.query('select (select count(*) from public.orders) as o, (select count(*) from public.products) as p')
      await admin0.query(MIGRATION)
      const after = await admin0.query('select (select count(*) from public.orders) as o, (select count(*) from public.products) as p')
      eq(String(after.rows[0].o), String(before.rows[0].o), 'orders preserved')
      eq(String(after.rows[0].p), String(before.rows[0].p), 'products preserved')
      const stillWorks = await createOrder(participantA, randomUUID(), [item(products.Sandwich, 1)], 'cash', 'T-99')
      eq(stillWorks.rows[0].order_status, 'pending', 'ordering still works')
    })

    for (const client of [admin, volunteer1, volunteer2, participantA, participantB, anon]) await client.end()
    await admin0.end()
  } finally {
    await embedded.stop()
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error('\nHarness error:', (error && (error.stack || error.message)) || String(error))
  process.exit(1)
})
