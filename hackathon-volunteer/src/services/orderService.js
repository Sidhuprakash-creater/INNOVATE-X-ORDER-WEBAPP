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

  async markDelivered(orderId) {
    // 1. Try atomic database RPC
    const rpcRes = await supabase.rpc('mark_order_delivered', { p_order_id: orderId })
    if (!rpcRes.error) return rpcRes

    // 2. Fallback direct update for standalone client
    return supabase
      .from('orders')
      .update({
        order_status: 'delivered',
        delivered_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .eq('order_status', 'pending')
      .select()
      .maybeSingle()
  },
}
