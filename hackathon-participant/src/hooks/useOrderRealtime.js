import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

/**
 * Calls `onChange(payload)` whenever this order changes in the database.
 * On a (re)connection `onChange(undefined)` is passed so the caller can
 * refetch anything it may have missed. Returns true while the subscription is live.
 */
export function useOrderRealtime(orderId, onChange) {
  const [live, setLive] = useState(false)
  const latest = useRef(onChange)
  latest.current = onChange
  const hadConnected = useRef(false)

  useEffect(() => {
    if (!orderId) return undefined
    let active = true

    const channel = supabase
      .channel(`order:${orderId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` },
        (payload) => {
          if (active) latest.current?.(payload)
        },
      )
      .subscribe((status) => {
        if (!active) return
        setLive(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') {
          if (hadConnected.current) latest.current?.()
          hadConnected.current = true
        }
      })

    return () => {
      active = false
      hadConnected.current = false
      supabase.removeChannel(channel)
    }
  }, [orderId])

  return live
}
