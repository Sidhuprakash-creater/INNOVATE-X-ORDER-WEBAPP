import { useRealtimeQuery } from './useRealtimeQuery'
import { orderService } from '../services/orderService'

/**
 * Orders list that stays live. `key` describes the query (filter, search,
 * page) and `fetcher` loads it — see pages for usage.
 */
export function useRealtimeOrders(key, fetcher, options) {
  return useRealtimeQuery({ table: 'orders', key, fetcher, ...options })
}

/** Dashboard totals, recomputed by the database on every order change. */
export function useDashboardStats() {
  return useRealtimeQuery({ table: 'orders', key: 'stats', fetcher: orderService.getStats })
}
