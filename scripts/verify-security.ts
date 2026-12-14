/**
 * Phase 1 acceptance checks against your real Supabase project, using ONLY
 * the public anon key (exactly what a browser has).
 *
 *   npm run verify:security        # asks for the admin PIN
 *
 * Side effect: leaves one tiny test JPEG in party-photos/originals/ (anon can't
 * delete it, which is the point). It isn't linked from the photos table, so
 * it never shows on the site. Delete it from the dashboard if you like.
 */
import { randomUUID } from 'node:crypto'
import { anonClient, getAdminPin, untypedAnonClient } from './lib/env'

const BUCKET = 'party-photos'
// 1x1 JPEG.
const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
)

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

async function main() {
  const pin = await getAdminPin()
  const db = anonClient()
  const raw = untypedAnonClient() // for deliberately forbidden operations

  console.log('\n-- Reads --')
  const teams = await db.from('teams').select('*').order('sort_order')
  check('anon can read 5 teams', !teams.error && teams.data?.length === 5, teams.error?.message ?? `${teams.data?.length} rows`)

  const settings = await raw.from('settings').select('*')
  check('anon cannot read settings', !!settings.error || settings.data?.length === 0, settings.error?.message ?? `${settings.data?.length} rows`)

  console.log('\n-- Direct writes are blocked --')
  for (const [table, row] of [
    ['attendees', { name: `Intruder ${randomUUID().slice(0, 8)}` }],
    ['matches', { stage: 'group', round: 1, team_a: 1, team_b: 2 }],
    ['teams', { id: 99, name: 'Intruders', leader: 'Nobody', color: '#000000' }],
  ] as const) {
    const res = await raw.from(table).insert(row)
    check(`anon cannot INSERT into ${table}`, !!res.error, res.error?.message ?? 'insert succeeded!')
  }

  const upd = await raw.from('teams').update({ name: 'Hacked' }).eq('id', 1).select()
  check('anon cannot UPDATE teams', !!upd.error || upd.data?.length === 0, upd.error?.message ?? `${upd.data?.length} rows changed`)

  const del = await raw.from('attendees').delete().neq('name', '').select()
  check('anon cannot DELETE attendees', !!del.error || del.data?.length === 0, del.error?.message ?? `${del.data?.length} rows deleted`)

  const hiddenPhoto = await raw.from('photos').insert({ path: 'evil.exe', thumb_path: 'x', uploader_name: 'x' })
  check('anon cannot insert photo row with a bad path', !!hiddenPhoto.error, hiddenPhoto.error?.message)

  const preHidden = await raw.from('photos').insert({
    path: `originals/${randomUUID()}.jpg`,
    thumb_path: `thumbs/${randomUUID()}.jpg`,
    hidden: true,
  })
  check('anon cannot set photos.hidden', !!preHidden.error, preHidden.error?.message)

  console.log('\n-- Admin PIN --')
  const wrong = await db.rpc('verify_admin_pin', { pin: `${pin}-wrong` })
  check('verify_admin_pin(wrong) = false', wrong.data === false, wrong.error?.message ?? String(wrong.data))
  const empty = await db.rpc('verify_admin_pin', { pin: '' })
  check('verify_admin_pin(empty) = false', empty.data === false, empty.error?.message ?? String(empty.data))
  const right = await db.rpc('verify_admin_pin', { pin })
  check('verify_admin_pin(correct) = true', right.data === true, right.error?.message ?? String(right.data))

  const direct = await raw.rpc('require_admin', { pin })
  check('require_admin is not callable from the browser', !!direct.error)

  const badImport = await db.rpc('admin_import_attendees', { pin: `${pin}-wrong`, names: ['Should Not Exist'] })
  check('admin_import_attendees rejects a wrong PIN', !!badImport.error, badImport.error?.message)

  console.log('\n-- Storage --')
  const name = `originals/${randomUUID()}.jpg`
  const up = await db.storage.from(BUCKET).upload(name, new Blob([TINY_JPEG], { type: 'image/jpeg' }), {
    contentType: 'image/jpeg',
    upsert: false,
  })
  check('anon can upload a small JPEG', !up.error, up.error?.message ?? name)

  if (!up.error) {
    await db.storage.from(BUCKET).remove([name])
    const still = await db.storage.from(BUCKET).list('full', { search: name.slice(5) })
    check('anon cannot delete it', !still.error && (still.data?.length ?? 0) === 1, still.error?.message ?? `${still.data?.length} found after delete`)

    const over = await db.storage.from(BUCKET).upload(name, new Blob([TINY_JPEG], { type: 'image/jpeg' }), {
      contentType: 'image/jpeg',
      upsert: true,
    })
    check('anon cannot overwrite it', !!over.error, over.error?.message)
  }

  const big = await db.storage
    .from(BUCKET)
    .upload(`originals/${randomUUID()}.jpg`, new Blob([new Uint8Array(10 * 1024 * 1024)], { type: 'image/jpeg' }), {
      contentType: 'image/jpeg',
      upsert: false,
    })
  check('10 MB upload is rejected', !!big.error, big.error?.message)

  const txt = await db.storage
    .from(BUCKET)
    .upload(`originals/${randomUUID()}.jpg`, new Blob(['hello'], { type: 'text/plain' }), { contentType: 'text/plain' })
  check('non-image upload is rejected', !!txt.error, txt.error?.message)

  const badName = await db.storage
    .from(BUCKET)
    .upload(`random/${randomUUID()}.jpg`, new Blob([TINY_JPEG], { type: 'image/jpeg' }), { contentType: 'image/jpeg' })
  check('upload outside originals/ or thumbs/ is rejected', !!badName.error, badName.error?.message)

  console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) FAILED.`}`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
