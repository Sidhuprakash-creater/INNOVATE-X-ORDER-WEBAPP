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

  /** Permanently delete a product (admin-only via RLS). Returns deleted row(s). */
  remove(id) {
    return supabase.from('products').delete().eq('id', id).select()
  },

  /**
   * Upload an image file to the public `product-images` bucket and return its
   * public URL. Bucket + admin-only write policies are created by migration
   * 0002_admin_tools.sql.
   */
  async uploadImage(file) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    const path = `${Date.now()}-${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from('product-images').upload(path, file, {
      cacheControl: '3600',
      contentType: file.type || 'image/*',
      upsert: false,
    })
    if (error) return { error }
    const { data } = supabase.storage.from('product-images').getPublicUrl(path)
    return { data: { publicUrl: data?.publicUrl } }
  },
}
