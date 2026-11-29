import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { productService } from '../services/productService'

/** How long a product that just went out of stock stays highlighted. */
const FLASH_MS = 6000

/**
 * Applies one Realtime change to the local product list.
 * Exported so it can be tested without a live connection.
 */
export function applyProductChange(products, payload) {
  const { eventType, new: row, old } = payload
  if (eventType === 'DELETE') return products.filter((product) => product.id !== old?.id)
  if (!row || (eventType !== 'INSERT' && eventType !== 'UPDATE')) return products
  return products.some((product) => product.id === row.id)
    ? products.map((product) => (product.id === row.id ? row : product))
    : [...products, row]
}

/**
 * Products list + live availability. One Realtime subscription; if it drops,
 * a slow poll keeps availability from going stale silently.
 */
export function useProducts() {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [live, setLive] = useState(false)
  const [justUnavailable, setJustUnavailable] = useState(() => new Set())

  const latest = useRef(products)
  latest.current = products
  const alive = useRef(false)
  const hadConnected = useRef(false)
  const flashTimers = useRef(new Map())

  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true)
    const { data, error } = await productService.getProducts()
    if (!alive.current) return
    setLoading(false)
    if (error) {
      // Keep whatever is already on screen; surface only hard failures.
      if (!background) setError(error.message)
      return
    }
    setProducts(data)
    setError(null)
  }, [])

  const flash = useCallback((id) => {
    setJustUnavailable((prev) => new Set(prev).add(id))
    clearTimeout(flashTimers.current.get(id))
    flashTimers.current.set(
      id,
      setTimeout(() => {
        flashTimers.current.delete(id)
        setJustUnavailable((prev) => {
          const next = new Set(prev)
          next.delete(id)
          return next
        })
      }, FLASH_MS),
    )
  }, [])

  useEffect(() => {
    alive.current = true
    load()

    const channel = supabase
      .channel('products')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (payload) => {
        if (payload.eventType === 'UPDATE' && payload.new && !payload.new.available) {
          const before = latest.current.find((product) => product.id === payload.new.id)
          if (before?.available) flash(payload.new.id)
        }
        setProducts((prev) => applyProductChange(prev, payload))
      })
      .subscribe((status) => {
        if (!alive.current) return
        setLive(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') {
          // A re-connection after a drop may have missed events.
          if (hadConnected.current) load(true)
          hadConnected.current = true
        }
      })

    const timers = flashTimers.current
    return () => {
      alive.current = false
      hadConnected.current = false
      timers.forEach(clearTimeout)
      timers.clear()
      supabase.removeChannel(channel)
    }
  }, [load, flash])

  // Realtime is down: poll slowly until it is back.
  useEffect(() => {
    if (live) return undefined
    const id = setInterval(() => load(true), 15000)
    return () => clearInterval(id)
  }, [live, load])

  return useMemo(
    () => ({ products, loading, error, live, justUnavailable, refetch: load }),
    [products, loading, error, live, justUnavailable, load],
  )
}
