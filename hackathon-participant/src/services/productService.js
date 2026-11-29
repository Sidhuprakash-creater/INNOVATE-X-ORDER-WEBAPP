import { supabase } from '../lib/supabase'

const SELECT = 'id, name, description, price, image_url, available'

export const productService = {
  /** All products; the UI keeps out-of-stock ones visible but disabled. */
  getProducts() {
    return supabase.from('products').select(SELECT).order('created_at').order('name')
  },

  /** Fresh availability for the given ids — used right before ordering. */
  getAvailability(ids) {
    if (ids.length === 0) return Promise.resolve({ data: [], error: null })
    return supabase.from('products').select('id, available').in('id', ids)
  },
}
