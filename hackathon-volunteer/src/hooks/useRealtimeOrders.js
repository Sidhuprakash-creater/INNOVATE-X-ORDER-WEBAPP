import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export function useRealtimeOrders(mode, fetchFn) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [live, setLive] = useState(false)

  const load = useCallback(
    async (background = false) => {
      if (!background) setLoading(true)
      const res = await fetchFn()
      if (res.error) {
        if (!background) {
          setError(res.error.message)
          setLoading(false)
        }
        return
      }
      setData(res.data ?? [])
      setError(null)
      if (!background) setLoading(false)
    },
    [fetchFn],
  )

  useEffect(() => {
    load()

    const channel = supabase
      ?.channel(`volunteer-orders-${mode}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          load(true)
        },
      )
      .subscribe((status) => {
        setLive(status === 'SUBSCRIBED')
      })

    return () => {
      channel?.unsubscribe()
    }
  }, [mode, load])

  return { data, loading, error, live, refetch: () => load(), setData }
}
