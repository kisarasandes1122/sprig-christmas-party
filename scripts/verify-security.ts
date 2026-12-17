/**
 * Phase 1 acceptance checks against your real Supabase project, using ONLY
 * the public anon key (exactly what a browser has).
 *
 *   npm run verify:security        # asks for the admin PIN
 *
 * Side effects (all tiny, all removed by `npm run reset:event`): one unlinked
 * test JPEG (anon can't delete it, which is the point) and one HIDDEN test
 * photo, used to prove hidden photos never reach the public.
 */
import { randomUUID } from 'node:crypto'
import { ADMIN_FUNCTIONS, isPinError } from './lib/adminFunctions'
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
  // Every table and view the site reads. A missing grant shows up as
  // "permission denied for table …" (migration 0011).
  for (const table of ['attendees', 'matches', 'photos', 'team_counts', 'games', 'team_scores'] as const) {
    const r = await raw.from(table).select('*').limit(1)
    check(`anon can read ${table}`, !r.error, r.error?.message ?? '')
  }

  const settings = await raw.from('settings').select('*')
  check('anon cannot read settings', !!settings.error || settings.data?.length === 0, settings.error?.message ?? `${settings.data?.length} rows`)

  const votes = await raw.from('votes').select('*')
  check('anon cannot read votes (who voted for whom stays private)', !!votes.error || votes.data?.length === 0, votes.error?.message ?? `${votes.data?.length} rows`)

  const state = await raw.rpc('vote_public_state')
  const vs = state.data as { status?: string; winners?: unknown } | null
  check('vote_public_state shows winners only after Reveal', !state.error && (vs?.status === 'revealed' || vs?.winners == null), state.error?.message ?? JSON.stringify(vs))

  console.log('\n-- Direct writes are blocked --')
  for (const [table, row] of [
    ['attendees', { name: `Intruder ${randomUUID().slice(0, 8)}` }],
    ['matches', { stage: 'group', round: 1, team_a: 1, team_b: 2 }],
    ['teams', { id: 99, name: 'Intruders', leader: 'Nobody', color: '#000000' }],
    ['team_scores', { game_id: 'bingo', team_id: 1, points: 999 }],
    ['votes', { category: 'men', voter_id: randomUUID(), nominee_id: randomUUID() }],
    ['games', { id: 'cheating', name: 'Cheating' }],
  ] as const) {
    const res = await raw.from(table).insert(row)
    check(`anon cannot INSERT into ${table}`, !!res.error, res.error?.message ?? 'insert succeeded!')
  }

  for (const [table, row] of [
    ['settings', { key: 'admin_pin_hash', value: 'x' }],
    ['photos', { path: 'originals/x.jpg', thumb_path: 'thumbs/x.jpg' }],
  ] as const) {
    const res = await raw.from(table).upsert(row)
    check(`anon cannot upsert into ${table}`, !!res.error, res.error?.message ?? 'upsert succeeded!')
  }
  // Real columns and filters, so a pass means "refused", not "malformed request".
  const updates = [
    ['attendees', { name: 'Hacked' }, 'name'],
    ['matches', { score_a: 99 }, 'id'],
    ['photos', { hidden: false }, 'id'],
    ['settings', { value: 'x' }, 'key'],
  ] as const
  for (const [table, patch, col] of updates) {
    const u = await raw.from(table).update(patch).not(col, 'is', null).select()
    check(`anon cannot UPDATE ${table}`, (!!u.error && u.status !== 400) || u.data?.length === 0, u.error?.message ?? `${u.data?.length} rows changed`)
  }
  for (const [table, col] of [['teams', 'id'], ['matches', 'id'], ['photos', 'id'], ['settings', 'key']] as const) {
    const d = await raw.from(table).delete().not(col, 'is', null).select()
    check(`anon cannot DELETE ${table}`, (!!d.error && d.status !== 400) || d.data?.length === 0, d.error?.message ?? `${d.data?.length} rows deleted`)
  }
  const view = await raw.from('team_counts').insert({ team_id: 1, member_count: 99 })
  check('anon cannot write to the team_counts view', !!view.error, view.error?.message)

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

  for (const f of ADMIN_FUNCTIONS) {
    const bad: string[] = []
    for (const p of [`${pin}-wrong`, '', null]) {
      const r = await raw.rpc(f.name, { [f.pinArg]: p, ...f.args })
      if (!isPinError(r.error)) bad.push(`${JSON.stringify(p)} -> ${r.error?.message ?? 'succeeded!'}`)
    }
    check(`${f.name} rejects a wrong, empty and missing PIN`, bad.length === 0, bad.join('; '))
  }

  // cast_vote is the one public write: it refuses an unknown voter whatever the status.
  const fakeVote = await raw.rpc('cast_vote', { p_voter_id: randomUUID(), p_category: 'men', p_nominee_id: randomUUID() })
  check('cast_vote refuses an unknown voter (or a closed vote)', !!fakeVote.error, fakeVote.error?.message ?? 'vote accepted!')

  const hugePin = await db.rpc('verify_admin_pin', { pin: 'x'.repeat(200_000) })
  check('a 200 KB PIN is refused without work', hugePin.data === false || !!hugePin.error, hugePin.error?.message ?? String(hugePin.data))

  console.log('\n-- Storage --')
  const name = `originals/${randomUUID()}.jpg`
  const up = await db.storage.from(BUCKET).upload(name, new Blob([TINY_JPEG], { type: 'image/jpeg' }), {
    contentType: 'image/jpeg',
    upsert: false,
  })
  check('anon can upload a small JPEG', !up.error, up.error?.message ?? name)

  if (!up.error) {
    await db.storage.from(BUCKET).remove([name])
    const still = await fetch(db.storage.from(BUCKET).getPublicUrl(name).data.publicUrl)
    check('anon cannot delete it', still.ok, `HTTP ${still.status} after delete`)

    const over = await db.storage.from(BUCKET).upload(name, new Blob([TINY_JPEG], { type: 'image/jpeg' }), {
      contentType: 'image/jpeg',
      upsert: true,
    })
    check('anon cannot overwrite it', !!over.error, over.error?.message)
  }

  const justOver = await db.storage
    .from(BUCKET)
    .upload(`originals/${randomUUID()}.jpg`, new Blob([new Uint8Array(5 * 1024 * 1024 + 1024)], { type: 'image/jpeg' }), {
      contentType: 'image/jpeg',
      upsert: false,
    })
  check('5 MB + 1 KB upload is rejected', !!justOver.error, justOver.error?.message)

  const png = await db.storage
    .from(BUCKET)
    .upload(`originals/${randomUUID()}.jpg`, new Blob([TINY_JPEG], { type: 'image/png' }), { contentType: 'image/png' })
  check('only JPEG is accepted (PNG rejected)', !!png.error, png.error?.message)

  const exe = await db.storage
    .from(BUCKET)
    .upload(`originals/${randomUUID()}.jpg`, new Blob(['MZ'], { type: 'application/octet-stream' }), { contentType: 'application/octet-stream' })
  check('a binary file is rejected', !!exe.error, exe.error?.message)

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

  console.log('\n-- Hidden photos --')
  const hid = randomUUID()
  const putTiny = (n: string) => db.storage.from(BUCKET).upload(n, new Blob([TINY_JPEG], { type: 'image/jpeg' }), { contentType: 'image/jpeg', upsert: false })
  const [o, t] = await Promise.all([putTiny(`originals/${hid}.jpg`), putTiny(`thumbs/${hid}.jpg`)])
  const ins = await db.from('photos').insert({ path: `originals/${hid}.jpg`, thumb_path: `thumbs/${hid}.jpg`, uploader_name: '<b>Security check</b>', width: 1, height: 1 })
  check('a test photo can be added the public way', !o.error && !t.error && !ins.error, o.error?.message ?? t.error?.message ?? ins.error?.message)
  const mine = (await db.rpc('admin_list_photos', { p_pin: pin })).data?.find((p) => p.path === `originals/${hid}.jpg`)
  check('uploader name was cleaned of HTML', mine?.uploader_name === 'Security check', String(mine?.uploader_name))
  if (mine) {
    const h = await db.rpc('set_photo_hidden', { p_pin: pin, p_photo_id: mine.id, p_hidden: true })
    check('admin can hide it', !h.error, h.error?.message)
    const byId = await raw.from('photos').select('*').eq('id', mine.id)
    const byPath = await raw.from('photos').select('*').eq('path', `originals/${hid}.jpg`)
    const all = await raw.from('photos').select('id').limit(10000)
    check('hidden photo is not returned to the public (by id, by path, in the list)', byId.data?.length === 0 && byPath.data?.length === 0 && !all.data?.some((p) => p.id === mine.id))
    const gone = await db.storage.from(BUCKET).remove([`originals/${hid}.jpg`])
    check('its file cannot be deleted by the public', (gone.data?.length ?? 0) === 0, gone.error?.message)
  }

  console.log(`\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) FAILED.`}`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
