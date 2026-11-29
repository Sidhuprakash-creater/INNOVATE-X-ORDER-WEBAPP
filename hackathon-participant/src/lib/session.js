import { supabase } from './supabase'

let pending = null

/**
 * Participants never see a login form. On first visit we open an anonymous
 * Supabase Auth session; that session is what scopes RLS (and Realtime) to
 * their own orders. Concurrent callers share one in-flight request.
 */
export function ensureParticipantSession() {
  if (!pending) {
    pending = start().catch((error) => {
      pending = null
      throw error
    })
  }
  return pending
}

async function start() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session

  const { data: anon, error } = await supabase.auth.signInAnonymously()
  if (error) throw new Error(explain(error))
  if (!anon.session) throw new Error('Could not start a session. Please reload the page.')
  return anon.session
}

function explain(error) {
  const text = `${error?.code ?? ''} ${error?.message ?? ''}`.toLowerCase()
  if (text.includes('anonymous') || text.includes('signup')) {
    return 'Participant sign-in is turned off. Ask the organiser to enable "Allow anonymous sign-ins" in Supabase (Authentication → Providers), then reload.'
  }
  if (!error?.code) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  return error.message || 'Could not start a session. Please try again.'
}
