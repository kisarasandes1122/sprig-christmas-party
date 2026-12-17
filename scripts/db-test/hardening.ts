/**
 * Phase 5 hardening tests on embedded Postgres with the real migrations, as anon.
 *
 *   npm run test:db:hardening
 */
import { randomUUID } from 'node:crypto'
import { ADMIN_FUNCTIONS } from '../lib/adminFunctions'
import { assert, startTestDb, TEST_PIN } from './harness'

const db = await startTestDb()
const c = await db.anonClient()

async function errorOf(sql: string, params: unknown[]): Promise<string | null> {
  try {
    await c.query(sql, params)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

const one = async <T>(sql: string, params: unknown[] = []) => (await c.query(sql, params)).rows[0] as T

const putObject = (name: string) =>
  c.query("insert into storage.objects (bucket_id, name, metadata) values ('party-photos', $1, '{\"size\": 1000}')", [name])

async function addPhoto(name: string | null = null) {
  const id = randomUUID()
  await putObject(`originals/${id}.jpg`)
  await putObject(`thumbs/${id}.jpg`)
  const row = await one<{ id: string; uploader_name: string | null }>(
    'insert into public.photos (path, thumb_path, uploader_name, width, height) values ($1, $2, $3, 100, 100) returning id, uploader_name',
    [`originals/${id}.jpg`, `thumbs/${id}.jpg`, name],
  )
  return { ...row, uuid: id }
}

/** What the Storage API does for remove(): DELETE as the caller, under RLS. */
const deleteObject = async (name: string) =>
  (await c.query("delete from storage.objects where bucket_id = 'party-photos' and name = $1 returning name", [name])).rowCount

try {
  // Every admin function: wrong and missing PIN -------------------------------------
  const inDb = (
    await db.admin.query<{ proname: string }>(
      `select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and (p.proargnames[1] in ('pin', 'p_pin'))
         and p.proname not in ('verify_admin_pin', 'require_admin')`,
    )
  ).rows.map((r) => r.proname)
  const listed = ADMIN_FUNCTIONS.map((f) => f.name)
  const missing = inDb.filter((n) => !listed.includes(n))
  assert(missing.length === 0, `admin functions missing from scripts/lib/adminFunctions.ts: ${missing.join(', ')}`)

  for (const f of ADMIN_FUNCTIONS) {
    for (const pin of ['wrong-pin', null, '']) {
      const entries = Object.entries({ [f.pinArg]: pin, ...f.args })
      const sql = `select public.${f.name}(${entries.map(([k], i) => `${k} => $${i + 1}`).join(', ')})`
      const msg = await errorOf(sql, entries.map(([, v]) => v))
      assert(msg && /Invalid admin PIN/.test(msg), `${f.name} with PIN ${JSON.stringify(pin)}: ${msg ?? 'succeeded!'}`)
    }
  }
  console.log(`PASS  all ${ADMIN_FUNCTIONS.length} admin functions reject a wrong, empty or missing PIN`)

  // Names are cleaned --------------------------------------------------------------
  const w = await one<{ name: string }>('select (public.add_walkin($1, $2)).name', [TEST_PIN, '  <b>Ann</b>​   <i>Lee</i> '])
  assert(w.name === 'Ann Lee', `walk-in cleaned: "${w.name}"`)
  const s = await one<{ name: string }>('select (public.add_walkin($1, $2)).name', [TEST_PIN, '<script>alert(1)</script>Zed'])
  assert(!/[<>]/.test(s.name), `script tag stripped: "${s.name}"`)
  assert(/Please enter a name/.test((await errorOf('select public.add_walkin($1, $2)', [TEST_PIN, '<img src=x onerror=alert(1)>'])) ?? ''), 'markup-only name rejected')
  assert(/far too long/.test((await errorOf('select public.add_walkin($1, $2)', [TEST_PIN, 'x'.repeat(5000)])) ?? ''), 'huge name rejected')
  assert(/1 to 60/.test((await errorOf('select public.add_walkin($1, $2)', [TEST_PIN, 'y'.repeat(61)])) ?? ''), '61 chars rejected')
  assert(/already on the list/.test((await errorOf('select public.add_walkin($1, $2)', [TEST_PIN, '<u>ann lee</u>'])) ?? ''), 'duplicate after cleaning')

  const added = await one<{ n: number }>('select public.admin_import_attendees($1, $2) as n', [
    TEST_PIN,
    ['<b>Bo Ray</b>', '<br>', 'Cy\u0007 Dee', 'z'.repeat(70)],
  ])
  assert(added.n === 2, `import added ${added.n}, expected 2`)
  const names = (await c.query<{ name: string }>("select name from public.attendees where name in ('Bo Ray', 'Cy Dee')")).rows
  assert(names.length === 2, 'imported names cleaned')
  assert(/max 500/.test((await errorOf('select public.admin_import_attendees($1, $2)', [TEST_PIN, Array.from({ length: 501 }, (_, i) => `P${i}`)])) ?? ''), '501 names rejected')

  const p = await addPhoto('  <em>Kaush</em>‍ ')
  assert(p.uploader_name === 'Kaush', `uploader cleaned: "${p.uploader_name}"`)
  const blank = await addPhoto('<i></i>')
  assert(blank.uploader_name === null, 'markup-only uploader becomes no name')
  console.log('PASS  names lose HTML, control and zero-width characters; huge or empty names are rejected')

  // Reset + purge ------------------------------------------------------------------
  const hidden = await addPhoto('Hidden')
  await c.query('select public.set_photo_hidden($1, $2, true)', [TEST_PIN, hidden.id])
  const orphan = `originals/${randomUUID()}.jpg`
  await putObject(orphan)

  assert((await deleteObject(orphan)) === 0, 'no deleting before the purge window')
  assert(/Type RESET EVENT DATA/.test((await errorOf('select public.admin_reset_event($1, $2)', [TEST_PIN, 'reset'])) ?? ''), 'wrong phrase rejected')

  // Some event data to wipe.
  await c.query('select public.generate_group_schedule($1)', [TEST_PIN])
  const anyone = await one<{ id: string }>("select id from public.attendees where not is_leader and team_id is null limit 1")
  await c.query('select public.assign_team($1, $2)', [TEST_PIN, anyone.id])

  // During the window but before rows are gone, in-use files stay protected.
  await db.admin.query("insert into public.settings (key, value) values ('photo_purge_until', (now() + interval '1 minute')::text)")
  assert((await deleteObject(`originals/${hidden.uuid}.jpg`)) === 0, 'hidden photo file protected even in the window')
  assert((await deleteObject(`thumbs/${p.uuid}.jpg`)) === 0, 'visible photo file protected even in the window')
  await db.admin.query("delete from public.settings where key = 'photo_purge_until'")

  const r = await one<{ r: { matches: number; photos: number; attendees: number } }>('select public.admin_reset_event($1, $2) as r', [TEST_PIN, 'RESET EVENT DATA'])
  assert(r.r.matches === 10 && r.r.photos === 3 && r.r.attendees === 4, `reset counts ${JSON.stringify(r.r)}`)
  const left = (await c.query('select 1 from public.attendees')).rows
  assert(left.length === 0, 'every guest removed (leaders are chosen on the day, so none are kept)')
  assert((await one<{ n: number }>('select count(*)::int as n from public.teams')).n === 5, 'teams kept')
  assert((await db.admin.query("select 1 from public.settings where key = 'admin_pin_hash'")).rowCount === 1, 'PIN kept')

  const objects = (await c.query<{ name: string; in_use: boolean }>('select * from public.admin_list_storage_objects($1)', [TEST_PIN])).rows
  assert(objects.length === 7 && objects.every((o) => !o.in_use), `objects listed as orphans: ${objects.length}`)
  for (const o of objects) assert((await deleteObject(o.name)) === 1, `purge ${o.name}`)
  console.log('PASS  reset needs PIN + phrase, keeps teams and the PIN, removes every guest, and lets only orphan files be purged in the window')

  await putObject(`originals/${randomUUID()}.jpg`)
  await c.query('select public.admin_end_photo_purge($1)', [TEST_PIN])
  const last = (await c.query<{ name: string }>('select name from public.admin_list_storage_objects($1)', [TEST_PIN])).rows[0]
  assert((await deleteObject(last.name)) === 0, 'window closed: nothing deletable')
  await db.admin.query("insert into public.settings (key, value) values ('photo_purge_until', (now() - interval '1 second')::text)")
  assert((await deleteObject(last.name)) === 0, 'expired window: nothing deletable')
  console.log('PASS  the purge window closes on request and by itself')

  // Supabase refuses DELETE/UPDATE without WHERE when reached through the API
  // (safe-update guard), which this local database doesn't have. Check the source.
  const fns = (await db.admin.query(
    `select p.proname, p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prolang = (select oid from pg_language where lanname = 'plpgsql')`,
  )).rows as { proname: string; prosrc: string }[]
  const unsafe: string[] = []
  for (const f of fns) {
    for (const stmt of f.prosrc.replace(/--[^\n]*/g, '').split(';')) {
      const t = stmt.trim()
      if (/^(delete\s+from|update\s+\S+\s+set)\b/i.test(t) && !/\bwhere\b/i.test(t)) unsafe.push(`${f.proname}: ${t.slice(0, 60)}`)
    }
  }
  assert(unsafe.length === 0, `DELETE/UPDATE without WHERE (fails on Supabase): ${unsafe.join(' | ')}`)
  console.log(`PASS  no function deletes or updates without WHERE (${fns.length} functions checked)`)
  console.log('All hardening checks passed.')
} finally {
  await db.stop()
}
