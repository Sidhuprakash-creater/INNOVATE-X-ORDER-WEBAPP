import { supabase } from '../lib/supabase'

export const staffService = {
  /** The signed-in user's own profile; null when the account is not staff. */
  getMyProfile(userId) {
    return supabase.from('staff_profiles').select('*').eq('user_id', userId).maybeSingle()
  },
}

/** Maps a sign-in failure to a message staff can act on. */
export function explainSignInError(error) {
  const code = error?.code
  if (code === 'invalid_credentials') return 'Incorrect email or password.'
  if (code === 'email_not_confirmed') {
    return 'This email has not been confirmed yet. Ask an admin to confirm it in Supabase (Authentication → Users).'
  }
  if (code === 'user_banned') return 'This account has been disabled.'
  if (!code) return 'Could not reach the server. Check your connection and try again.'
  return error.message || 'Sign in failed. Please try again.'
}
