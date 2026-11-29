import { useRealtimeQuery } from './useRealtimeQuery'
import { productService } from '../services/productService'

/** Product list that stays live; `setData` allows optimistic updates. */
export function useRealtimeProducts() {
  return useRealtimeQuery({ table: 'products', key: 'products', fetcher: productService.list })
}
