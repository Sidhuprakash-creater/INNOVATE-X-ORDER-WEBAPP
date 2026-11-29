import { supabase } from '../lib/supabase'

const ORDER_SELECT = [
  '*',
  'items:order_items(product_id, product_name, price, quantity)',
  'deliverer:staff_profiles!orders_delivered_by_fkey(name)',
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

  /** Pending orders, oldest first — a fair delivery queue. */
  listPending() {
    return supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('order_status', 'pending')
      .order('created_at', { ascending: true })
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

  /** Aggregate numbers computed by the database. */
  getStats() {
    return supabase.rpc('get_dashboard_stats')
  },

  /** Marks the order delivered through the database function (idempotent). */
  markDelivered(orderId) {
    return supabase.rpc('mark_order_delivered', { p_order_id: orderId })
  },
}
