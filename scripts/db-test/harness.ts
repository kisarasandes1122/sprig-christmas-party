/**
 * Throwaway real PostgreSQL 17 (embedded-postgres) with a minimal stand-in for
 * the Supabase bits our migrations touch (roles, extensions schema, storage
 * tables, realtime publication). Applies supabase/migrations + seed.sql.
 *
 * Used by simulate-teams.ts and concurrency-teams.ts. Nothing here touches
 * your real Supabase project.
 */
import EmbeddedPostgres from 'embedded-postgres'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import pg from 'pg'

export const TEST_PIN = 'test-pin-1977'
const ROOT = resolve(import.meta.dirname, '../..')

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema extensions;
  grant usage on schema public, extensions to anon, authenticated;
  -- Like newer Supabase projects: NO automatic table privileges for the API
  -- roles, so a missing grant in a migration fails here too (it once only
  -- showed up on a real project: "permission denied for table attendees").
  alter default privileges in schema public grant all on functions to anon, authenticated;
  create schema storage;
  grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, created_at timestamptz default now(), unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
`

export type TestDb = {
  port: number
  /** New client connected as the API "anon" role (like the browser). */
  anonClient: () => Promise<pg.Client>
  /** Superuser client for setup/inspection. */
  admin: pg.Client
  stop: () => Promise<void>
}

export async function startTestDb(port = 54000 + Math.floor(Math.random() * 1000)): Promise<TestDb> {
  const dir = mkdtempSync(join(tmpdir(), 'sprig-pg-'))
  const server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {} })
  await server.initialise()
  await server.start()

  const admin = server.getPgClient()
  await admin.connect()
  await admin.query(SUPABASE_STUB)

  const migrations = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()
  for (const f of migrations) await admin.query(readFileSync(join(ROOT, 'supabase/migrations', f), 'utf8'))
  await admin.query(readFileSync(join(ROOT, 'supabase/seed.sql'), 'utf8'))
  // Low bcrypt cost keeps thousands of PIN checks fast in tests.
  await admin.query(
    `insert into public.settings (key, value) values ('admin_pin_hash', extensions.crypt($1, extensions.gen_salt('bf', 4)))
     on conflict (key) do update set value = excluded.value`,
    [TEST_PIN],
  )

  const clients: pg.Client[] = []
  return {
    port,
    admin,
    anonClient: async () => {
      const c = new pg.Client({ host: 'localhost', port, user: 'postgres', password: 'postgres', database: 'postgres' })
      await c.connect()
      await c.query('set role anon')
      clients.push(c)
      return c
    },
    stop: async () => {
      await Promise.all(clients.map((c) => c.end().catch(() => {})))
      await admin.end().catch(() => {})
      await server.stop()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** Current headcount per team id (leaders included). */
export async function teamCounts(c: pg.Client): Promise<number[]> {
  const { rows } = await c.query<{ member_count: number }>('select member_count from public.team_counts order by team_id')
  return rows.map((r) => r.member_count)
}

export function spread(counts: number[]): number {
  return Math.max(...counts) - Math.min(...counts)
}

export function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Wipe everyone but the leaders, then add `n` unassigned guests. Returns their ids. */
export async function resetWithGuests(c: pg.Client, n: number, prefix = 'Guest'): Promise<string[]> {
  await c.query('select public.admin_reset_teams($1)', [TEST_PIN])
  const existing = await c.query<{ id: string }>('select id from public.attendees where not is_leader')
  for (const { id } of existing.rows) await c.query('select public.admin_remove_attendee($1, $2)', [TEST_PIN, id])
  const names = Array.from({ length: n }, (_, i) => `${prefix} ${String(i + 1).padStart(2, '0')}`)
  await c.query('select public.admin_import_attendees($1, $2)', [TEST_PIN, names])
  const { rows } = await c.query<{ id: string }>('select id from public.attendees where not is_leader order by name')
  return rows.map((r) => r.id)
}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`)
}
