import { supabase } from '../lib/supabase'
import { getPlacedOrderIds, recordPlacedOrder } from '../lib/session'

/**
 * Creates the order through a database function (SECURITY DEFINER). The server
 * recomputes the total from live prices and refuses unavailable products, so a
 * stale client can never place an invalid order.
 *
 * `requestId` makes the call idempotent: a retry after a lost response returns
 * the order that was already created instead of a duplicate.
 */
export const orderService = {
  createOrder({ requestId, participant, paymentMethod, items }) {
    return supabase.rpc('create_order', {
      p_request_id: requestId,
      p_team_id: participant.teamId,
      p_leader_name: participant.leaderName,
      p_table_number: participant.tableNumber,
      p_phone: participant.phone,
      p_payment_method: paymentMethod,
      p_items: items.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
    })
  },

  /** One order with its items. Returns null when the order is not this participant's. */
  getOrder(orderId) {
    return supabase
      .from('orders')
      .select('*, items:order_items(product_id, product_name, price, quantity)')
      .eq('id', orderId)
      .maybeSingle()
  },

  /** All orders placed by this participant or team. */
  async listMyOrders(teamId) {
    const normalizedTeamId = teamId ? teamId.trim().toUpperCase() : null
    const localIds = getPlacedOrderIds(normalizedTeamId)

    // 1. Query orders matching current team_id if provided
    if (normalizedTeamId) {
      const { data: teamOrders, error: teamError } = await supabase
        .from('orders')
        .select('*, items:order_items(product_id, product_name, price, quantity)')
        .eq('team_id', normalizedTeamId)
        .order('created_at', { ascending: false })

      if (!teamError && teamOrders && teamOrders.length > 0) {
        teamOrders.forEach((o) => recordPlacedOrder(o.id, normalizedTeamId))
        return { data: teamOrders, error: null }
      }
    }

    // 2. Query orders matching current user session
    const { data: serverOrders, error } = await supabase
      .from('orders')
      .select('*, items:order_items(product_id, product_name, price, quantity)')
      .order('created_at', { ascending: false })

    if (!error && serverOrders && serverOrders.length > 0) {
      serverOrders.forEach((o) => recordPlacedOrder(o.id, o.team_id))
      return { data: serverOrders, error: null }
    }

    // 3. Fallback if session rotated or query was empty: look up by saved IDs
    if (localIds.length > 0) {
      const { data: fallbackOrders, error: fallbackError } = await supabase
        .from('orders')
        .select('*, items:order_items(product_id, product_name, price, quantity)')
        .in('id', localIds)
        .order('created_at', { ascending: false })

      if (!fallbackError && fallbackOrders) {
        return { data: fallbackOrders, error: null }
      }
    }

    return { data: serverOrders ?? [], error }
  },
}

/** Maps a failed order creation to a message the participant can act on. */
export function explainOrderError(error) {
  const code = error?.code
  // P0004 invalid input, P0005 out of stock, P0003 session expired: the
  // database message is already participant-friendly and specific.
  if (code === 'P0003' || code === 'P0004' || code === 'P0005') {
    return { message: error.message, outOfStock: code === 'P0005' }
  }
  if (!code) {
    return { message: 'Order could not be placed. Check your connection and try again.', outOfStock: false }
  }
  return { message: 'Order could not be placed. Please try again.', outOfStock: false }
}
