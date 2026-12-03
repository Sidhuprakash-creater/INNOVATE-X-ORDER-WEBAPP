import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configError =
  url && anonKey
    ? null
    : 'Supabase is not configured. Copy .env.example to .env and fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'

export const supabase = configError
  ? null
  : createClient(url, anonKey, { auth: { storageKey: 'innovate-volunteer-auth' } })
