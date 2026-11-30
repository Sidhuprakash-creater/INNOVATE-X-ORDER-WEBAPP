import { supabase } from '../lib/supabase'

const ORDER_SELECT =
  'id, order_number, team_id, leader_name, table_number, phone, total_amount, payment_method, payment_status, order_status, created_at, delivered_at, items:order_items(product_id, product_name, price, quantity)'

export const orderService = {
  async listPending() {
    return supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('order_status', 'pending')
      .order('created_at', { ascending: true })
  },

  async listDelivered() {
    return supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('order_status', 'delivered')
      .order('delivered_at', { ascending: false })
      .limit(30)
  },

  /** Team ID is verified server-side by mark_order_delivered (migration 0002). */
  async markDelivered(orderId, teamId) {
    return supabase.rpc('mark_order_delivered', { p_order_id: orderId, p_team_id: teamId })
  },
}
