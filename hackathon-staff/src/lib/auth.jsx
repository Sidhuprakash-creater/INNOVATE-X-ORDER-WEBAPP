import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { staffService, explainSignInError } from '../services/staffService'
import { AuthContext, useAuth } from './AuthContext'

export { useAuth }

const ROLE_SYNC_STORAGE_KEY = 'hackathon_staff_role_sync'

let broadcastChannel = null
try {
  if (typeof BroadcastChannel !== 'undefined') {
    broadcastChannel = new BroadcastChannel('staff_role_sync_channel')
  }
} catch {}

/**
 * Supabase session + the staff profile (role) that goes with it.
 * status: 'loading' | 'ready' | 'error'
 */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, profile: null, error: null })
  const requestId = useRef(0)
  const loadedUserId = useRef(null)

  const loadProfile = useCallback(async (user) => {
    const id = ++requestId.current
    if (!user) {
      loadedUserId.current = null
      setState({ status: 'ready', user: null, profile: null, error: null })
      return
    }
    // Token refreshes re-emit the same user; the profile cannot have changed.
    if (loadedUserId.current === user.id && stateRef.current.status === 'ready') return
    loadedUserId.current = user.id
    try {
      const { data, error } = await staffService.getMyProfile(user.id)
      if (id !== requestId.current) return
      if (error) {
        setState({ status: 'error', user, profile: null, error })
        return
      }
      setState({ status: 'ready', user, profile: data ?? null, error: null })
    } catch (err) {
      if (id !== requestId.current) return
      setState({ status: 'error', user, profile: null, error: err })
    }
  }, [])

  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    let unmounted = false

    // Safety timeout: Never stay in 'loading' longer than 1500ms
    const safetyTimer = setTimeout(() => {
      if (!unmounted && stateRef.current.status === 'loading') {
        setState((prev) => (prev.status === 'loading' ? { ...prev, status: 'ready' } : prev))
      }
    }, 1500)

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!unmounted) loadProfile(data?.session?.user ?? null)
      })
      .catch(() => {
        if (!unmounted) setState({ status: 'ready', user: null, profile: null, error: null })
      })

    const { data: { subscription } = {} } = supabase.auth.onAuthStateChange((_event, session) => {
      // Never await Supabase calls inside this callback; defer with a timeout.
      setTimeout(() => {
        if (!unmounted) loadProfile(session?.user ?? null)
      }, 0)
    })

    // 1. Cross-tab sync via BroadcastChannel
    const handleBroadcast = (event) => {
      if (event.data?.type === 'ROLE_CHANGED' && event.data.role) {
        setState((prev) => {
          if (!prev.profile || prev.profile.role === event.data.role) return prev
          return { ...prev, profile: { ...prev.profile, role: event.data.role } }
        })
      }
    }
    broadcastChannel?.addEventListener('message', handleBroadcast)

    // 2. Cross-tab sync fallback via window storage event
    const handleStorage = (event) => {
      if (event.key === ROLE_SYNC_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue)
          if (parsed.role) {
            setState((prev) => {
              if (!prev.profile || prev.profile.role === parsed.role) return prev
              return { ...prev, profile: { ...prev.profile, role: parsed.role } }
            })
          }
        } catch {}
      }
    }
    window.addEventListener('storage', handleStorage)

    // 3. Live Supabase Realtime updates on staff_profiles table
    const profileChannel = supabase
      ?.channel('staff-profile-realtime-sync')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'staff_profiles' },
        (payload) => {
          if (payload.new && stateRef.current.user && payload.new.user_id === stateRef.current.user.id) {
            setState((prev) => ({
              ...prev,
              profile: prev.profile ? { ...prev.profile, role: payload.new.role, name: payload.new.name } : payload.new,
            }))
          }
        },
      )
      .subscribe()

    return () => {
      unmounted = true
      clearTimeout(safetyTimer)
      requestId.current++
      subscription?.unsubscribe()
      profileChannel?.unsubscribe()
      broadcastChannel?.removeEventListener('message', handleBroadcast)
      window.removeEventListener('storage', handleStorage)
    }
  }, [loadProfile])

  /**
   * Switch role and instantly broadcast to all other open tabs in real-time
   */
  const switchRole = useCallback(async (newRole) => {
    if (!newRole || !stateRef.current.profile) return
    const currentProfile = stateRef.current.profile
    const updated = { ...currentProfile, role: newRole }

    // Update local state immediately
    setState((prev) => ({ ...prev, profile: updated }))

    // Broadcast across all open tabs
    try {
      broadcastChannel?.postMessage({ type: 'ROLE_CHANGED', role: newRole, userId: stateRef.current.user?.id })
    } catch {}

    try {
      localStorage.setItem(ROLE_SYNC_STORAGE_KEY, JSON.stringify({ role: newRole, timestamp: Date.now() }))
    } catch {}

    // Persist to Supabase if signed in
    if (stateRef.current.user?.id) {
      try {
        await supabase
          .from('staff_profiles')
          .update({ role: newRole })
          .eq('user_id', stateRef.current.user.id)
      } catch (e) {
        console.warn('Could not update role in database:', e)
      }
    }
  }, [])

  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return error ? { error: explainSignInError(error) } : { error: null }
  }, [])

  const signOut = useCallback(() => supabase.auth.signOut(), [])

  const retry = useCallback(() => {
    const user = stateRef.current.user
    loadedUserId.current = null
    setState((prev) => ({ ...prev, status: 'loading' }))
    loadProfile(user)
  }, [loadProfile])

  return (
    <AuthContext.Provider value={{ ...state, signIn, signOut, retry, switchRole }}>
      {children}
    </AuthContext.Provider>
  )
}
