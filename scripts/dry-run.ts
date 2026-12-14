/**
 * Full dress rehearsal against the deployed backend, then back to clean.
 *
 *   npm run dry-run              # asks for the PIN and to type DRY RUN
 *
 *  1. Reset + import roster.csv (like the morning of the party)
 *  2. 30 fake guests check in: every one spun, teams stay even
 *  3. Beer pong: schedule, all 10 group games scored, standings checked
 *     against an independent count, the Final, the champions
 *  4. 300 photos: 30 phones x 10 photos at once; one hidden and checked
 *  5. Reset again: only the real roster and leaders remain, no files left
 *
 * WIPES ALL EVENT DATA (twice). Run it before the party, never during.
 */
import { readFile } from 'node:fs/promises'
import type { Match } from '../src/lib/database.types'
import { anonClient, getAdminPin } from './lib/env'
import { confirmPhrase, makePhotoSet, mb, percentile, pool, rpc, simulateUploads, type Db } from './lib/ops'
import { resetEvent } from './lib/reset'
import { parseRoster } from './lib/roster'

const GUESTS = 30
const PHONES = 30
const PER_PHONE = 10

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

type Standing = { team_id: number; played: number; wins: number; losses: number; cups_for: number; cups_against: number; rank: number }

async function matches(db: Db): Promise<Match[]> {
  const { data, error } = await db.from('matches').select('*')
  if (error) throw error
  return data ?? []
}

async function main() {
  const db = anonClient()
  const roster = parseRoster(await readFile('roster.csv', 'utf8'))
  const pin = await getAdminPin()
  if (!(await rpc<boolean>(db, 'verify_admin_pin', { pin }))) throw new Error('That PIN is wrong.')
  console.log(`Project: ${process.env.VITE_SUPABASE_URL}`)
  if (!(await confirmPhrase('This wipes all event data, runs a full rehearsal, then wipes it again.', 'DRY RUN'))) return
  const t0 = Date.now()

  console.log('\n== 1. Reset and load the roster ==')
  const first = await resetEvent(db, pin, roster)
  check('starts clean with the roster', first.clean, `${first.after.guests} roster guests, ${first.after.leaders} leaders`)

  console.log(`\n== 2. ${GUESTS} guests check in ==`)
  const names = Array.from({ length: GUESTS }, (_, i) => `Dry run guest ${String(i + 1).padStart(2, '0')}`)
  await rpc(db, 'admin_import_attendees', { pin, names })
  const { data: guests } = await db.from('attendees').select('id, name').in('name', names)
  check(`${GUESTS} fake guests added`, guests?.length === GUESTS)
  // Two kiosks at once.
  const spinTimes: number[] = []
  const spun = await pool(guests ?? [], 2, async (g) => {
    const t = Date.now()
    const r = await db.rpc('assign_team', { p_pin: pin, p_attendee_id: g.id })
    spinTimes.push(Date.now() - t)
    return !r.error
  })
  check('every guest got a team', spun.every(Boolean), `${spun.filter(Boolean).length}/${GUESTS}, median ${percentile(spinTimes, 50)} ms`)
  const { data: tc } = await db.from('team_counts').select('member_count').order('team_id')
  const sizes = (tc ?? []).map((r) => r.member_count as number)
  check('teams are even (spread <= 1)', Math.max(...sizes) - Math.min(...sizes) <= 1, sizes.join('/'))

  console.log('\n== 3. Beer pong ==')
  await rpc(db, 'generate_group_schedule', { p_pin: pin, p_force: true })
  const group = (await matches(db)).filter((m) => m.stage === 'group').sort((a, b) => a.round - b.round || (a.table_no ?? 0) - (b.table_no ?? 0))
  check('schedule: 10 group games over 5 rounds', group.length === 10 && new Set(group.map((m) => m.round)).size === 5)
  const tally = new Map<number, { w: number; l: number; f: number; a: number }>()
  const add = (team: number, w: number, l: number, f: number, a: number) => {
    const t = tally.get(team) ?? { w: 0, l: 0, f: 0, a: 0 }
    tally.set(team, { w: t.w + w, l: t.l + l, f: t.f + f, a: t.a + a })
  }
  for (const [i, m] of group.entries()) {
    await rpc(db, 'set_match_status', { p_pin: pin, p_match_id: m.id, p_status: 'live' })
    const aWins = (i * 7) % 3 !== 0
    const loser = (i * 3) % 10
    const [sa, sb] = aWins ? [10, loser] : [loser, 10]
    await rpc(db, 'record_result', { p_pin: pin, p_match_id: m.id, p_score_a: sa, p_score_b: sb, p_overtime: false })
    add(m.team_a!, aWins ? 1 : 0, aWins ? 0 : 1, sa, sb)
    add(m.team_b!, aWins ? 0 : 1, aWins ? 1 : 0, sb, sa)
  }
  const standings = await rpc<Standing[]>(db, 'beer_pong_standings')
  const agree = standings.every((s) => {
    const t = tally.get(s.team_id)!
    return s.played === 4 && s.wins === t.w && s.losses === t.l && s.cups_for === t.f && s.cups_against === t.a
  })
  check('standings match an independent count', agree, standings.map((s) => `#${s.rank} T${s.team_id} ${s.wins}W`).join(', '))

  let final
  const auto = await db.rpc('generate_final', { p_pin: pin })
  if (auto.error?.hint === 'needs_decision') {
    const top = (auto.error.details ?? '').split(',').map(Number)
    console.log(`  tie at the top (${top.join(', ')}): the admin picks the finalists`)
    final = await rpc<Match>(db, 'generate_final', { p_pin: pin, p_team_a: top[0], p_team_b: top[1] })
  } else if (auto.error) throw new Error(`generate_final: ${auto.error.message}`)
  else final = auto.data as unknown as Match
  check('Final created', !!final?.team_a && !!final?.team_b, `T${final?.team_a} vs T${final?.team_b}`)
  await rpc(db, 'set_match_status', { p_pin: pin, p_match_id: final.id, p_status: 'live' })
  await rpc(db, 'record_result', { p_pin: pin, p_match_id: final.id, p_score_a: 10, p_score_b: 8, p_overtime: false })
  const done = (await matches(db)).find((m) => m.stage === 'final')
  check('champions decided', done?.status === 'done' && done.score_a === 10, `Team ${done?.team_a} won 10-8`)

  console.log(`\n== 4. ${PHONES * PER_PHONE} photos ==`)
  const set = makePhotoSet(PER_PHONE, 300)
  const run = await simulateUploads(anonClient, PHONES, set)
  check(`${PHONES} phones x ${PER_PHONE} photos uploaded with no failures`, run.failures.length === 0, `${run.ok} ok in ${run.seconds.toFixed(0)} s, ${run.retried} retried, median ${(percentile(run.times, 50) / 1000).toFixed(1)} s${run.failures[0] ? `; first failure: ${run.failures[0]}` : ''}`)
  const { count: visible } = await db.from('photos').select('id', { count: 'exact', head: true })
  check(`gallery shows ${PHONES * PER_PHONE} photos`, visible === PHONES * PER_PHONE, `${visible}`)
  const usage = (await rpc<{ objects: number; bytes: number }[]>(db, 'admin_storage_usage', { p_pin: pin }))[0]
  check('300 photos stay well under 200 MB', Number(usage.bytes) < 200 * 1024 * 1024, `${mb(Number(usage.bytes))} in ${usage.objects} files`)
  const { data: one } = await db.from('photos').select('id').limit(1).single()
  await rpc(db, 'set_photo_hidden', { p_pin: pin, p_photo_id: one!.id, p_hidden: true })
  const { count: afterHide } = await db.from('photos').select('id', { count: 'exact', head: true })
  const { data: leak } = await db.from('photos').select('id').eq('id', one!.id)
  check('a hidden photo disappears for the public', afterHide === PHONES * PER_PHONE - 1 && leak?.length === 0)

  console.log('\n== 5. Reset to the real roster ==')
  const last = await resetEvent(db, pin, roster)
  const { data: left } = await db.from('attendees').select('name, is_leader')
  const extra = (left ?? []).filter((a) => !a.is_leader && !roster.some((n) => n.toLowerCase() === a.name.toLowerCase()))
  check('clean again: no matches, photos or files; nobody has a team', last.clean, JSON.stringify(last.after))
  check('only the real roster and the 5 leaders remain', extra.length === 0 && last.after.leaders === 5, extra.length ? `unexpected: ${extra.map((e) => e.name).slice(0, 5).join(', ')}` : `${last.after.guests} roster guests`)

  console.log(`\nDry run took ${((Date.now() - t0) / 60000).toFixed(1)} min.`)
  if (failures) {
    console.error(`${failures} check(s) failed.`)
    process.exit(1)
  }
  console.log('All dry-run checks passed. 🪩')
}

main().catch((err) => {
  console.error((err as Error).message)
  process.exit(1)
})
