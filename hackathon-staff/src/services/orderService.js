import { supabase } from '../lib/supabase'

const BASE_ORDER_SELECT = [
  '*',
  'items:order_items(product_id, product_name, price, quantity)',
  'deliverer:staff_profiles!orders_delivered_by_fkey(name)',
].join(',')

const FULL_ORDER_SELECT = [
  BASE_ORDER_SELECT,
  'assignee:staff_profiles!orders_assigned_to_fkey(id, name, availability_status)',
].join(',')

function isSchemaMissingError(error) {
  if (!error) return false
  const msg = String(error.message || '').toLowerCase()
  return (
    error.code === 'PGRST200' ||
    error.code === '42703' ||
    error.code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  )
}

export const ORDER_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
]

/** Keeps the search term safe inside PostgREST's `or=(...)` syntax. */
export function sanitizeSearch(value) {
  return String(value ?? '')
    .replace(/[,():%*#"']/g, '')
    .trim()
    .slice(0, 40)
}

async function queryOrdersWithFallback(buildQuery) {
  const res = await buildQuery(FULL_ORDER_SELECT)
  if (res.error && isSchemaMissingError(res.error)) {
    return buildQuery(BASE_ORDER_SELECT)
  }
  return res
}

export const orderService = {
  /** One page of orders for the admin monitor. Resolves to { data, count, error }. */
  list({ filter = 'all', search = '', page = 0, pageSize = 50 }) {
    return queryOrdersWithFallback((selectCols) => {
      let query = supabase.from('orders').select(selectCols, { count: 'exact' })
      if (filter === 'pending' || filter === 'delivered') query = query.eq('order_status', filter)
      if (filter === 'cash' || filter === 'upi') query = query.eq('payment_method', filter)

      const term = sanitizeSearch(search)
      if (term) {
        const like = `ilike.%${term}%`
        query = query.or(`order_number.${like},team_id.${like},table_number.${like},phone.${like}`)
      }
      return query.order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
    })
  },

  /** Pending orders, newest first (LIFO queue order). */
  listPending() {
    return queryOrdersWithFallback((selectCols) =>
      supabase
        .from('orders')
        .select(selectCols)
        .eq('order_status', 'pending')
        .order('created_at', { ascending: false })
        .limit(200),
    )
  },

  /** Most recently delivered orders. */
  listDelivered() {
    return queryOrdersWithFallback((selectCols) =>
      supabase
        .from('orders')
        .select(selectCols)
        .eq('order_status', 'delivered')
        .order('delivered_at', { ascending: false })
        .limit(50),
    )
  },

  /** Completed deliveries for /admin/history. Resolves to { data, count, error }. */
  listHistory({ page = 0, pageSize = 20 }) {
    return queryOrdersWithFallback((selectCols) =>
      supabase
        .from('orders')
        .select(selectCols, { count: 'exact' })
        .eq('order_status', 'delivered')
        .order('delivered_at', { ascending: false })
        .range(page * pageSize, page * pageSize + pageSize - 1),
    )
  },

  listRecent(limit = 8) {
    return queryOrdersWithFallback((selectCols) =>
      supabase.from('orders').select(selectCols).order('created_at', { ascending: false }).limit(limit),
    )
  },

  /** Live volunteer list + their currently assigned pending order. */
  async listVolunteerMonitor() {
    const [volsRes, activeRes] = await Promise.all([
      supabase
        .from('staff_profiles')
        .select('id, name, role, availability_status, last_seen_at, created_at')
        .eq('role', 'volunteer')
        .order('created_at', { ascending: true }),
      supabase
        .from('orders')
        .select('id, order_number, table_number, team_id, assigned_to, assignment_status, assigned_at, accepted_at, assignment_expires_at')
        .eq('order_status', 'pending')
        .not('assigned_to', 'is', null),
    ])

    // Graceful fallback if 0004_volunteer_assignment.sql hasn't been applied yet
    if (isSchemaMissingError(volsRes.error) || isSchemaMissingError(activeRes.error)) {
      const basicVols = await supabase
        .from('staff_profiles')
        .select('id, name, role, created_at')
        .eq('role', 'volunteer')
        .order('created_at', { ascending: true })
      if (basicVols.error) return { data: [], error: basicVols.error, migrationPending: true }
      return {
        data: (basicVols.data ?? []).map((v) => ({
          ...v,
          availability_status: 'OFFLINE',
          currentOrder: null,
        })),
        error: null,
        migrationPending: true,
      }
    }

    if (volsRes.error) return { data: [], error: volsRes.error }
    if (activeRes.error) return { data: [], error: activeRes.error }

    const byVolunteer = new Map()
    for (const o of activeRes.data ?? []) {
      byVolunteer.set(o.assigned_to, o)
    }

    const combined = (volsRes.data ?? []).map((v) => ({
      ...v,
      currentOrder: byVolunteer.get(v.id) ?? null,
    }))
    return { data: combined, error: null, migrationPending: false }
  },

  /** Assignment audit trail from order_assignments. */
  async listAssignmentHistory(limit = 30) {
    const res = await supabase
      .from('order_assignments')
      .select('id, order_id, volunteer_id, assigned_at, accepted_at, declined_at, expired_at, completed_at, status, order:orders(order_number, team_id, table_number), volunteer:staff_profiles(name)')
      .order('assigned_at', { ascending: false })
      .limit(limit)
    if (isSchemaMissingError(res.error)) return { data: [], error: null }
    return res
  },

  async getAssignmentConfig() {
    const res = await supabase.from('assignment_config').select('*').eq('id', 1).maybeSingle()
    if (isSchemaMissingError(res.error)) return { data: null, error: null }
    return res
  },

  updateAcceptTimeout(seconds) {
    return supabase.rpc('admin_update_assignment_config', { p_accept_timeout_seconds: seconds })
  },

  triggerReassignment() {
    return supabase.rpc('expire_and_reassign_orders')
  },

  /** Aggregate numbers computed by the database. */
  getStats() {
    return supabase.rpc('get_dashboard_stats')
  },

  /** Marks the order delivered through the database function (idempotent). */
  markDelivered(orderId) {
    return supabase.rpc('mark_order_delivered', { p_order_id: orderId })
  },
}
