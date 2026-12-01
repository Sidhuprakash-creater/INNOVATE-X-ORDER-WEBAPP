import { supabase } from '../lib/supabase'

const ORDER_SELECT = [
  'id',
  'order_number',
  'team_id',
  'leader_name',
  'table_number',
  'phone',
  'total_amount',
  'payment_method',
  'payment_status',
  'order_status',
  'assigned_to',
  'assignment_status',
  'assigned_at',
  'accepted_at',
  'assignment_expires_at',
  'created_at',
  'delivered_at',
  'items:order_items(product_id, product_name, price, quantity)',
].join(', ')

export const orderService = {
  /**
   * Fetch ONLY the single active order assigned to this volunteer.
   * Database RLS also enforces that volunteers only see orders assigned to them.
   */
  async getMyCurrentOrder(profileId) {
    if (!profileId) return { data: null, error: null }
    return supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('order_status', 'pending')
      .eq('assigned_to', profileId)
      .in('assignment_status', ['ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY'])
      .order('assigned_at', { ascending: false })
      .limit(1)
      .maybeSingle()
  },

  /** Orders delivered by this volunteer. */
  async listDelivered(profileId) {
    let query = supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('order_status', 'delivered')
      .order('delivered_at', { ascending: false })
      .limit(30)
    if (profileId) query = query.eq('delivered_by', profileId)
    return query
  },

  async acceptOrder(orderId) {
    return supabase.rpc('accept_assigned_order', { p_order_id: orderId })
  },

  async declineOrder(orderId) {
    return supabase.rpc('decline_assigned_order', { p_order_id: orderId })
  },

  async expireAndReassign() {
    return supabase.rpc('expire_and_reassign_orders')
  },

  /** Team ID is verified server-side by mark_order_delivered. */
  async markDelivered(orderId, teamId) {
    return supabase.rpc('mark_order_delivered', { p_order_id: orderId, p_team_id: teamId })
  },
}
