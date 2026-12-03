import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

const AuthContext = createContext(null)

/**
 * Supabase session + staff profile for the volunteer app.
 * Volunteers sign in with the name/email + password created by an admin.
 * Manages live availability_status (AVAILABLE / BUSY / OFFLINE) via RPC + Realtime.
 */
export function VolunteerProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, profile: null, error: null })
  const requestId = useRef(0)

  const loadProfile = useCallback(async (user) => {
    const id = ++requestId.current
    if (!user) {
      setState({ status: 'ready', user: null, profile: null, error: null })
      return
    }
    try {
      const { data, error } = await supabase.from('staff_profiles').select('*').eq('user_id', user.id).maybeSingle()
      if (id !== requestId.current) return
      if (error) {
        setState({ status: 'error', user, profile: null, error })
        return
      }

      let profile = data ?? null
      // Automatically mark volunteer AVAILABLE upon entering the app if currently OFFLINE
      if (profile && profile.availability_status === 'OFFLINE') {
        const { data: updated } = await supabase.rpc('set_volunteer_availability', { p_status: 'AVAILABLE' })
        if (updated) profile = updated
      }

      if (id !== requestId.current) return
      setState({ status: 'ready', user, profile, error: null })
    } catch (err) {
      if (id !== requestId.current) return
      setState({ status: 'error', user, profile: null, error: err })
    }
  }, [])

  useEffect(() => {
    let unmounted = false

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!unmounted) loadProfile(data?.session?.user ?? null)
      })
      .catch(() => {
        if (!unmounted) setState({ status: 'ready', user: null, profile: null, error: null })
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => {
        if (!unmounted) loadProfile(session?.user ?? null)
      }, 0)
    })

    return () => {
      unmounted = true
      requestId.current++
      subscription?.unsubscribe()
    }
  }, [loadProfile])

  // Subscribe to live availability updates on this volunteer's staff_profile
  useEffect(() => {
    if (!state.user?.id) return
    const channel = supabase
      ?.channel(`volunteer-profile-${state.user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'staff_profiles', filter: `user_id=eq.${state.user.id}` },
        (payload) => {
          if (payload.new) {
            setState((prev) => ({ ...prev, profile: payload.new }))
          }
        },
      )
      .subscribe()

    return () => {
      channel?.unsubscribe()
    }
  }, [state.user?.id])

  const setAvailability = useCallback(async (nextStatus) => {
    const { data, error } = await supabase.rpc('set_volunteer_availability', { p_status: nextStatus })
    if (!error && data) {
      setState((prev) => ({ ...prev, profile: data }))
    }
    return { data, error }
  }, [])

  const signIn = useCallback(async (nameOrEmail, password) => {
    const cleaned = nameOrEmail.trim()
    let email = cleaned

    if (!cleaned.includes('@')) {
      try {
        const { data: lookedUp } = await supabase.rpc('lookup_volunteer_email', { p_name: cleaned })
        if (lookedUp) email = lookedUp
      } catch {}

      if (!email.includes('@')) {
        const lower = cleaned.toLowerCase()
        if (lower === 'alex volunteer' || lower === 'volunteer') {
          email = 'volunteer@innovate.com'
        } else {
          const slug = lower.replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')
          email = `${slug}@volunteer.innovate.com`
        }
      }
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      const code = error.code
      const message =
        code === 'invalid_credentials'
          ? 'Incorrect volunteer name/email or password.'
          : code === 'email_not_confirmed'
            ? 'This account has not been confirmed yet. Ask an admin to confirm it in Supabase.'
            : !code
              ? 'Could not reach the server. Check your connection and try again.'
              : error.message
      return { error: message }
    }
    return { error: null }
  }, [])

  const signOut = useCallback(async () => {
    try {
      await supabase.rpc('set_volunteer_availability', { p_status: 'OFFLINE' })
    } catch {}
    await supabase.auth.signOut({ scope: 'local' })
    setState({ status: 'ready', user: null, profile: null, error: null })
  }, [])

  const retry = useCallback(() => {
    const user = state.user
    requestId.current++
    setState((prev) => ({ ...prev, status: 'loading' }))
    loadProfile(user)
  }, [loadProfile, state.user])

  return (
    <AuthContext.Provider value={{ ...state, signIn, signOut, retry, setAvailability }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useVolunteer() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useVolunteer must be used inside VolunteerProvider')
  return context
}
