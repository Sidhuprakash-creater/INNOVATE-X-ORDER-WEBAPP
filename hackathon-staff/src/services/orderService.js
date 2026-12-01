import { supabase } from '../lib/supabase'

const ORDER_SELECT = [
  '*',
  'items:order_items(product_id, product_name, price, quantity)',
  'deliverer:staff_profiles!orders_delivered_by_fkey(name)',
  'assignee:staff_profiles!orders_assigned_to_fkey(id, name, availability_status)',
].join(',')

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

export const orderService = {
  /** One page of orders for the admin monitor. Resolves to { data, count, error }. */
  list({ filter = 'all', search = '', page = 0, pageSize = 50 }) {
    let query = supabase.from('orders').select(ORDER_SELECT, { count: 'exact' })
    if (filter === 'pending' || filter === 'delivered') query = query.eq('order_status', filter)
    if (filter === 'cash' || filter === 'upi') query = query.eq('payment_method', filter)

    const term = sanitizeSearch(search)
    if (term) {
      const like = `ilike.%${term}%`
      query = query.or(`order_number.${like},team_id.${like},table_number.${like},phone.${like}`)
    }
    return query.order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  },

  /** Pending orders, newest first (LIFO queue order). */
  listPending() {
    return supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('order_status', 'pending')
      .order('created_at', { ascending: false })
      .limit(200)
  },

  /** Most recently delivered orders. */
  listDelivered() {
    return supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('order_status', 'delivered')
      .order('delivered_at', { ascending: false })
      .limit(50)
  },

  /** Completed deliveries for /admin/history. Resolves to { data, count, error }. */
  listHistory({ page = 0, pageSize = 20 }) {
    return supabase
      .from('orders')
      .select(ORDER_SELECT, { count: 'exact' })
      .eq('order_status', 'delivered')
      .order('delivered_at', { ascending: false })
      .range(page * pageSize, page * pageSize + pageSize - 1)
  },

  listRecent(limit = 8) {
    return supabase.from('orders').select(ORDER_SELECT).order('created_at', { ascending: false }).limit(limit)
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

    if (volsRes.error) return { data: null, error: volsRes.error }
    if (activeRes.error) return { data: null, error: activeRes.error }

    const byVolunteer = new Map()
    for (const o of activeRes.data ?? []) {
      byVolunteer.set(o.assigned_to, o)
    }

    const combined = (volsRes.data ?? []).map((v) => ({
      ...v,
      currentOrder: byVolunteer.get(v.id) ?? null,
    }))
    return { data: combined, error: null }
  },

  /** Assignment audit trail from order_assignments. */
  listAssignmentHistory(limit = 30) {
    return supabase
      .from('order_assignments')
      .select('id, order_id, volunteer_id, assigned_at, accepted_at, declined_at, expired_at, completed_at, status, order:orders(order_number, team_id, table_number), volunteer:staff_profiles(name)')
      .order('assigned_at', { ascending: false })
      .limit(limit)
  },

  getAssignmentConfig() {
    return supabase.from('assignment_config').select('*').eq('id', 1).maybeSingle()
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
