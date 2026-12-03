import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Human-readable problem with the environment, or null when configured. */
export const configError =
  url && anonKey
    ? null
    : 'Supabase is not configured. Copy .env.example to .env and fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'

export const supabase = configError
  ? null
  : createClient(url, anonKey, { auth: { storageKey: 'innovate-staff-admin-auth' } })
