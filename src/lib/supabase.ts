import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

/**
 * Browser Supabase client, created with the public anon key only.
 * Anything prefixed VITE_ is bundled into public JavaScript, so the
 * service_role key must NEVER be put in a VITE_* variable.
 */

export class MissingSupabaseEnvError extends Error {
  constructor(missing: string[]) {
    super(
      `Supabase is not configured: missing ${missing.join(' and ')}. ` +
        'Copy .env.example to .env.local (or set them in Netlify/Cloudflare Pages ' +
        'environment variables) and restart the dev server / redeploy.',
    )
    this.name = 'MissingSupabaseEnvError'
  }
}

export type AppSupabaseClient = SupabaseClient<Database>

let client: AppSupabaseClient | null = null

/**
 * Returns the shared Supabase client. Throws MissingSupabaseEnvError with a
 * clear message if the env vars are missing, so pages that don't need data
 * (Home, etc.) still render while data pages can show the error.
 */
export function getSupabase(): AppSupabaseClient {
  if (client) return client

  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  const missing = [!url && 'VITE_SUPABASE_URL', !anonKey && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean) as string[]
  if (missing.length) throw new MissingSupabaseEnvError(missing)

  client = createClient<Database>(url!, anonKey!, {
    // No Supabase Auth in this app: guests are anonymous, admins use a PIN.
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return client
}

if (import.meta.env.DEV && (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY)) {
  console.error(new MissingSupabaseEnvError(
    [!import.meta.env.VITE_SUPABASE_URL && 'VITE_SUPABASE_URL', !import.meta.env.VITE_SUPABASE_ANON_KEY && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean) as string[],
  ).message)
}
