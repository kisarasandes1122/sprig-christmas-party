import { createClient } from '@supabase/supabase-js'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import type { Database } from '../../src/lib/database.types'

function readEnv() {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Put them in .env.local (see .env.example).')
    process.exit(1)
  }
  return { url, key }
}

const options = { auth: { persistSession: false, autoRefreshToken: false } }

/** Typed anon client for scripts. Uses the same public env vars as the site. */
export function anonClient() {
  const { url, key } = readEnv()
  return createClient<Database>(url, key, options)
}

/** Untyped anon client, for deliberately attempting forbidden operations in tests. */
export function untypedAnonClient() {
  const { url, key } = readEnv()
  return createClient(url, key, options)
}

/** Admin PIN from ADMIN_PIN env var, or asked for interactively. Never stored. */
export async function getAdminPin(): Promise<string> {
  if (process.env.ADMIN_PIN) return process.env.ADMIN_PIN
  const rl = createInterface({ input: stdin, output: stdout })
  const pin = (await rl.question('Admin PIN: ')).trim()
  rl.close()
  return pin
}
