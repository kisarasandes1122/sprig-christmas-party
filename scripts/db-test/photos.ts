/**
 * Photo Dump SQL tests on a real (embedded) Postgres with our migrations.
 * Calls run as the anon role, like the browser. The storage schema is a
 * stand-in, but its RLS policies are the real ones from the migrations.
 *
 *   npm run test:db:photos
 */
import { randomUUID } from 'node:crypto'
import { assert, startTestDb, TEST_PIN } from './harness'

const db = await startTestDb()
const c = await db.anonClient()

async function expectError(sql: string, params: unknown[], match: RegExp, label: string) {
  try {
    await c.query(sql, params)
  } catch (e) {
    const msg = (e as Error).message
    assert(match.test(msg), `${label}: unexpected error "${msg}"`)
    return
  }
  assert(false, `${label}: expected an error`)
}

/** What the storage API does for an upload: insert the object row as the caller. */
const putObject = (name: string, size: number) =>
  c.query("insert into storage.objects (bucket_id, name, metadata) values ('party-photos', $1, jsonb_build_object('size', $2::bigint, 'mimetype', 'image/jpeg'))", [name, size])

async function addPhoto(name: string | null, size = 400_000) {
  const id = randomUUID()
  await putObject(`originals/${id}.jpg`, size)
  await putObject(`thumbs/${id}.jpg`, 40_000)
  const { rows } = await c.query<{ id: string }>('insert into public.photos (path, thumb_path, uploader_name, width, height) values ($1, $2, $3, 1200, 1600) returning id', [
    `originals/${id}.jpg`, `thumbs/${id}.jpg`, name,
  ])
  return rows[0].id
}

try {
  // Storage policy -----------------------------------------------------------
  const id = randomUUID()
  await putObject(`originals/${id}.jpg`, 1)
  await putObject(`thumbs/${id}.jpg`, 1)
  await expectError("insert into storage.objects (bucket_id, name) values ('party-photos', 'full/' || gen_random_uuid() || '.jpg')", [], /row-level security/i, 'old full/ path')
  await expectError("insert into storage.objects (bucket_id, name) values ('party-photos', 'originals/' || gen_random_uuid() || '.png')", [], /row-level security/i, 'non-jpg')
  await expectError("insert into storage.objects (bucket_id, name) values ('party-photos', 'originals/../evil.jpg')", [], /row-level security/i, 'path trick')
  console.log('PASS  storage accepts only originals/<uuid>.jpg and thumbs/<uuid>.jpg')

  // Photo row policy ----------------------------------------------------------
  const other = randomUUID()
  await expectError('insert into public.photos (path, thumb_path) values ($1, $2)', [`originals/${other}.jpg`, `thumbs/${other}.jpg`], /row-level security/i, 'objects missing')
  await expectError('insert into public.photos (path, thumb_path) values ($1, $2)', [`originals/${id}.jpg`, `thumbs/${other}.jpg`], /row-level security/i, 'mismatched uuid')
  await expectError('insert into public.photos (path, thumb_path, hidden) values ($1, $2, true)', [`originals/${id}.jpg`, `thumbs/${id}.jpg`], /permission denied/i, 'hidden column')
  await expectError('insert into public.photos (path, thumb_path, width) values ($1, $2, 0)', [`originals/${id}.jpg`, `thumbs/${id}.jpg`], /check constraint/i, 'zero width')
  await c.query('insert into public.photos (path, thumb_path, uploader_name, width, height) values ($1, $2, $3, 1600, 1200)', [`originals/${id}.jpg`, `thumbs/${id}.jpg`, 'Amaya'])
  await expectError('insert into public.photos (path, thumb_path) values ($1, $2)', [`originals/${id}.jpg`, `thumbs/${id}.jpg`], /duplicate key/i, 'same photo twice')
  console.log('PASS  photo rows need both uploaded objects, matching uuids, sane sizes, and no hidden flag')

  // Public can't change or delete --------------------------------------------
  await expectError('update public.photos set hidden = true', [], /permission denied/i, 'anon update')
  await expectError('delete from public.photos', [], /permission denied/i, 'anon delete')
  console.log('PASS  the public cannot update or delete photos')

  // Admin hide / unhide ---------------------------------------------------------
  const a = await addPhoto('Ben')
  const b = await addPhoto(null)
  const visible = async () => (await c.query<{ id: string }>('select id from public.photos')).rows.map((r) => r.id)
  assert((await visible()).length === 3, 'three visible')
  await expectError('select public.set_photo_hidden($1, $2, true)', ['wrong', a], /PIN|admin/i, 'wrong PIN hide')
  await expectError('select public.admin_list_photos($1)', ['wrong'], /PIN|admin/i, 'wrong PIN list')
  await expectError('select public.admin_storage_usage($1)', ['wrong'], /PIN|admin/i, 'wrong PIN usage')
  await expectError('select public.set_photo_hidden($1, $2, true)', [TEST_PIN, randomUUID()], /not found/i, 'unknown photo')

  const hid = (await c.query('select to_jsonb(public.set_photo_hidden($1, $2, true)) as p', [TEST_PIN, a])).rows[0].p
  assert(hid.hidden === true, 'returned row is hidden')
  assert(!(await visible()).includes(a), 'hidden photo invisible to the public')
  const all = (await c.query<{ id: string; hidden: boolean }>('select id, hidden from public.admin_list_photos($1)', [TEST_PIN])).rows
  assert(all.length === 3 && all.some((p) => p.id === a && p.hidden), 'admin list includes hidden')
  assert(all[0].id === b, 'admin list is newest first')
  await c.query('select public.set_photo_hidden($1, $2, false)', [TEST_PIN, a])
  assert((await visible()).includes(a), 'unhidden photo visible again')
  console.log('PASS  admin can hide / unhide with the PIN; hidden photos disappear for the public')

  // Storage usage ---------------------------------------------------------------
  const u = (await c.query('select * from public.admin_storage_usage($1)', [TEST_PIN])).rows[0]
  assert(Number(u.objects) === 6, `6 objects, got ${u.objects}`)
  assert(Number(u.original_bytes) === 1 + 400_000 * 2, `original bytes ${u.original_bytes}`)
  assert(Number(u.thumb_bytes) === 1 + 40_000 * 2, `thumb bytes ${u.thumb_bytes}`)
  assert(Number(u.bytes) === Number(u.original_bytes) + Number(u.thumb_bytes), 'total = originals + thumbs')
  console.log('PASS  storage usage adds up object sizes')

  console.log('\nAll photo checks passed.')
} finally {
  await db.stop()
}
