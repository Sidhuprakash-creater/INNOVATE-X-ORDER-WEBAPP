import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

let channelSeq = 0

/**
 * Loads `fetcher()` and keeps the result fresh through Realtime.
 *  - every change on `table` triggers a debounced refetch
 *  - when the subscription re-connects after a drop, it refetches
 *  - while the subscription is down, it polls every `pollMs` instead
 *
 * `key` (a string) describes the query: changing it reloads immediately
 * without re-subscribing. `fetcher` resolves to { data, error, count? }.
 *
 * Returns { data, count, loading, error, stale, live, refetch, setData }.
 * `stale` means a background refresh failed but older data is still shown.
 */
export function useRealtimeQuery({ table, key, fetcher, debounceMs = 300, pollMs = 10000 }) {
  const [state, setState] = useState({ data: null, count: null, loading: true, error: null, stale: false, live: false })

  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const alive = useRef(false)
  const hadConnected = useRef(false)
  const timer = useRef(null)

  const load = useCallback(async (background = false) => {
    if (!background) setState((prev) => ({ ...prev, loading: true }))

    let result
    try {
      result = (await fetcherRef.current()) ?? {}
    } catch (error) {
      result = { error }
    }
    if (!alive.current) return

    if (result.error) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: result.error.message || String(result.error),
        stale: background && prev.data !== null,
      }))
      return
    }
    setState((prev) => ({
      ...prev,
      data: result.data ?? null,
      count: result.count ?? null,
      loading: false,
      error: null,
      stale: false,
    }))
  }, [])

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => load(true), debounceMs)
  }, [load, debounceMs])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // Reload whenever the query changes.
  useEffect(() => {
    load()
  }, [key, load])

  // Subscribe once per mount and stay in sync.
  useEffect(() => {
    const channel = supabase
      .channel(`rt:${table}:${++channelSeq}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, schedule)
      .subscribe((status) => {
        if (!alive.current) return
        const live = status === 'SUBSCRIBED'
        setState((prev) => (prev.live === live ? prev : { ...prev, live }))
        if (live) {
          // A re-connection after a drop may have missed events.
          if (hadConnected.current) schedule()
          hadConnected.current = true
        }
      })

    return () => {
      clearTimeout(timer.current)
      hadConnected.current = false
      supabase.removeChannel(channel)
    }
  }, [table, schedule])

  // Realtime down: poll slowly until it is back.
  useEffect(() => {
    if (state.live) return undefined
    const id = setInterval(() => load(true), pollMs)
    return () => clearInterval(id)
  }, [state.live, load, pollMs])

  const setData = useCallback((updater) => {
    setState((prev) => ({
      ...prev,
      data: typeof updater === 'function' ? updater(prev.data) : updater,
    }))
  }, [])

  return { ...state, refetch: load, setData }
}
