import { supabase } from '../lib/supabase'

export const productService = {
  list() {
    return supabase.from('products').select('*').order('created_at', { ascending: true }).order('name')
  },

  create({ name, description, price, image_url, available }) {
    return supabase.from('products').insert({ name, description, price, image_url, available }).select().single()
  },

  /** Partial update — toggling availability is `update(id, { available: false })`. */
  update(id, patch) {
    return supabase.from('products').update(patch).eq('id', id).select().single()
  },
}
