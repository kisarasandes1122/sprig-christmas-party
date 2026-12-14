import type { SupabaseClient } from '@supabase/supabase-js'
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

let client: Promise<AppSupabaseClient> | null = null

/** The URL and anon key, or a MissingSupabaseEnvError (synchronous, so callers can fail fast). */
export function supabaseEnv(): { url: string; anonKey: string } {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  const missing = [!url && 'VITE_SUPABASE_URL', !anonKey && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean) as string[]
  if (missing.length) throw new MissingSupabaseEnvError(missing)
  return { url: url!, anonKey: anonKey! }
}

/**
 * The shared Supabase client. supabase-js is loaded on first use (its own
 * chunk), so pages can render, and the photo wall can show its first photos,
 * before the library has downloaded. Rejects with MissingSupabaseEnvError if
 * the env vars are missing, so pages that don't need data (Home, etc.) still
 * render while data pages can show the error.
 */
export function getSupabase(): Promise<AppSupabaseClient> {
  if (client) return client
  let env: { url: string; anonKey: string }
  try {
    env = supabaseEnv()
  } catch (err) {
    return Promise.reject(err)
  }
  const loading = import('@supabase/supabase-js').then(({ createClient }) =>
    createClient<Database>(env.url, env.anonKey, {
      // No Supabase Auth in this app: guests are anonymous, admins use a PIN.
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }),
  )
  // A failed chunk download (flaky Wi-Fi) shouldn't stick: let the next call try again.
  loading.catch(() => {
    if (client === loading) client = null
  })
  client = loading
  return loading
}

/**
 * For useEffect: once the client has loaded, run `setup` (which subscribes and
 * returns its own teardown), unless the effect was cleaned up first. Missing
 * env or a failed load just means no Realtime; the hooks' polling fallback
 * keeps data fresh. `after`: wait for this first (e.g. pageLoaded()).
 */
export function withSupabase(setup: (supabase: AppSupabaseClient) => () => void, after?: Promise<unknown>): () => void {
  let teardown: (() => void) | null = null
  let cancelled = false
  ;(after ?? Promise.resolve())
    .then(() => (cancelled ? Promise.reject(new Error('cancelled')) : getSupabase()))
    .then(
    (supabase) => {
      if (!cancelled) teardown = setup(supabase)
    },
    () => {},
  )
  return () => {
    cancelled = true
    teardown?.()
  }
}

if (import.meta.env.DEV && (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY)) {
  console.error(new MissingSupabaseEnvError(
    [!import.meta.env.VITE_SUPABASE_URL && 'VITE_SUPABASE_URL', !import.meta.env.VITE_SUPABASE_ANON_KEY && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean) as string[],
  ).message)
}
