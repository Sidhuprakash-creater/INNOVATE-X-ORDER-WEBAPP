import { supabase } from '../lib/supabase'
import { getPlacedOrderIds, recordPlacedOrder } from '../lib/session'

const BASE_ORDER_SELECT = '*, items:order_items(product_id, product_name, price, quantity)'
const FULL_ORDER_SELECT = [
  BASE_ORDER_SELECT,
  'volunteer:staff_profiles!orders_assigned_to_fkey(name, phone)',
  'deliverer:staff_profiles!orders_delivered_by_fkey(name, phone)',
].join(', ')

function isSchemaMissing(error) {
  if (!error) return false
  const msg = String(error.message || '').toLowerCase()
  return error.code === 'PGRST200' || error.code === '42703' || msg.includes('schema cache') || msg.includes('does not exist')
}

async function queryWithFallback(buildFn) {
  const res = await buildFn(FULL_ORDER_SELECT)
  if (res.error && isSchemaMissing(res.error)) {
    return buildFn(BASE_ORDER_SELECT)
  }
  return res
}

/**
 * Creates the order through a database function (SECURITY DEFINER). The server
 * recomputes the total from live prices and refuses unavailable products, so a
 * stale client can never place an invalid order.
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

  /** One order with its items + assigned volunteer contact. */
  getOrder(orderId) {
    return queryWithFallback((cols) => supabase.from('orders').select(cols).eq('id', orderId).maybeSingle())
  },

  /** All orders placed by this participant or team. */
  async listMyOrders(teamId) {
    const normalizedTeamId = teamId ? teamId.trim().toUpperCase() : null
    const localIds = getPlacedOrderIds(normalizedTeamId)

    // 1. Query orders matching current team_id if provided
    if (normalizedTeamId) {
      const { data: teamOrders, error: teamError } = await queryWithFallback((cols) =>
        supabase.from('orders').select(cols).eq('team_id', normalizedTeamId).order('created_at', { ascending: false }),
      )

      if (!teamError && teamOrders && teamOrders.length > 0) {
        teamOrders.forEach((o) => recordPlacedOrder(o.id, normalizedTeamId))
        return { data: teamOrders, error: null }
      }
    }

    // 2. Query orders matching current user session
    const { data: serverOrders, error } = await queryWithFallback((cols) =>
      supabase.from('orders').select(cols).order('created_at', { ascending: false }),
    )

    if (!error && serverOrders && serverOrders.length > 0) {
      serverOrders.forEach((o) => recordPlacedOrder(o.id, o.team_id))
      return { data: serverOrders, error: null }
    }

    // 3. Fallback if session rotated or query was empty: look up by saved IDs
    if (localIds.length > 0) {
      const { data: fallbackOrders, error: fallbackError } = await queryWithFallback((cols) =>
        supabase.from('orders').select(cols).in('id', localIds).order('created_at', { ascending: false }),
      )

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
  if (code === 'P0003' || code === 'P0004' || code === 'P0005') {
    return { message: error.message, outOfStock: code === 'P0005' }
  }
  if (!code) {
    return { message: 'Order could not be placed. Check your connection and try again.', outOfStock: false }
  }
  return { message: 'Order could not be placed. Please try again.', outOfStock: false }
}
