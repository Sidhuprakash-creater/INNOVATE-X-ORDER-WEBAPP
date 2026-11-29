import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { staffService, explainSignInError } from '../services/staffService'

const AuthContext = createContext(null)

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
    const { data, error } = await staffService.getMyProfile(user.id)
    if (id !== requestId.current) return
    if (error) {
      setState({ status: 'error', user, profile: null, error })
      return
    }
    setState({ status: 'ready', user, profile: data ?? null, error: null })
  }, [])

  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => loadProfile(data?.session?.user ?? null)).catch(() => setState({ status: 'ready', user: null, profile: null, error: null }))
    const { data: { subscription } = {} } = supabase.auth.onAuthStateChange((_event, session) => {
      // Never await Supabase calls inside this callback; defer with a timeout.
      setTimeout(() => loadProfile(session?.user ?? null), 0)
    })
    return () => {
      requestId.current++
      subscription?.unsubscribe()
    }
  }, [loadProfile])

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

  return <AuthContext.Provider value={{ ...state, signIn, signOut, retry }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}
