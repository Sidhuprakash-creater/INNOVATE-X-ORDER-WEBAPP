import { supabase } from '../lib/supabase'

export const staffService = {
  /** The signed-in user's own profile; null when the account is not staff. */
  getMyProfile(userId) {
    return supabase.from('staff_profiles').select('*').eq('user_id', userId).maybeSingle()
  },

  /** All staff members (admin RPC; falls back to staff_profiles if RPC isn't updated yet). */
  async listStaff() {
    const rpcRes = await supabase.rpc('admin_list_staff')
    if (!rpcRes.error) return rpcRes
    return supabase.from('staff_profiles').select('*').order('created_at', { ascending: true })
  },

  /** Create a staff auth user (email + password + phone) with a role — admin-only RPC. */
  createStaff(email, password, name, role, phone) {
    return supabase.rpc('admin_create_staff_user', {
      p_email: email,
      p_password: password,
      p_name: name,
      p_role: role,
      p_phone: phone,
    })
  },

  /** Remove a staff member's account (auth user + profile) — admin-only RPC. */
  removeStaff(userId) {
    return supabase.rpc('admin_remove_staff', { p_user_id: userId })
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
