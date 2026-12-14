import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Browser Supabase client, created with the public anon key only.
 * Never put the service_role key in VITE_* env vars: everything prefixed
 * VITE_ is bundled into the public JavaScript.
 *
 * Returns null when env vars are missing so the static event pages still
 * render (e.g. local dev before Supabase is configured).
 */
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null

export const isSupabaseConfigured = supabase !== null
