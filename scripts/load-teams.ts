/**
 * The Phase 3 concurrency test, against the deployed backend over the real API.
 *
 *   npm run load:teams                 # 5 rounds
 *   npm run load:teams -- --rounds 20
 *
 * Each round adds 10 test guests ("Concurrency test 1-01"…), then spins every
 * one of them from TWO separate clients at the same moment (20 simultaneous
 * calls, like a double-tap or a retry race). Checks: exactly one success per
 * guest, the other call says "already assigned" with the same team, the stored
 * team matches, and teams stay even. The test guests are removed afterwards
 * (keep them with --keep). Run it before the party, not during check-in.
 */
import { anonClient, getAdminPin } from './lib/env'
import { rpc, type Db } from './lib/ops'

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? Number(process.argv[i + 1]) : def
}
const ROUNDS = arg('rounds', 5)
const CLIENTS = 10
const GUESTS = 10
const keep = process.argv.includes('--keep')

const counts = async (db: Db) => {
  const { data, error } = await db.from('team_counts').select('team_id, member_count').order('team_id')
  if (error) throw error
  return (data ?? []).map((r) => r.member_count as number)
}
const spread = (c: number[]) => Math.max(...c) - Math.min(...c)

async function main() {
  const pin = await getAdminPin()
  const setup = anonClient()
  if (!(await rpc<boolean>(setup, 'verify_admin_pin', { pin }))) throw new Error('That PIN is wrong.')
  const clients = Array.from({ length: CLIENTS }, () => anonClient())
  const runId = Date.now().toString(36).slice(-4)
  let problems = 0
  const fail = (msg: string) => {
    problems++
    console.error(`FAIL  ${msg}`)
  }
  const created: string[] = []
  const latencies: number[] = []

  try {
    for (let round = 1; round <= ROUNDS; round++) {
      const names = Array.from({ length: GUESTS }, (_, i) => `Concurrency test ${runId}-${round}-${String(i + 1).padStart(2, '0')}`)
      await rpc(setup, 'admin_import_attendees', { pin, names })
      const { data: rows, error } = await setup.from('attendees').select('id, name').in('name', names)
      if (error || !rows || rows.length !== GUESTS) throw new Error(`Couldn't create test guests: ${error?.message ?? rows?.length}`)
      created.push(...rows.map((r) => r.id))
      const spreadBefore = spread(await counts(setup))

      const calls = rows.flatMap((g, i) => [
        { id: g.id, db: clients[i % CLIENTS] },
        { id: g.id, db: clients[(i + 5) % CLIENTS] },
      ])
      const results = await Promise.all(
        calls.map(async ({ id, db }) => {
          const t = Date.now()
          const r = await db.rpc('assign_team', { p_pin: pin, p_attendee_id: id })
          latencies.push(Date.now() - t)
          return r
        }),
      )

      const winners = new Map<string, number>()
      const losers = new Map<string, number>()
      results.forEach((r, i) => {
        const id = calls[i].id
        if (!r.error) {
          if (winners.has(id)) fail(`round ${round}: ${id} assigned twice`)
          winners.set(id, (r.data as { team: { id: number } }).team.id)
        } else if (r.error.message === 'already assigned') {
          losers.set(id, Number(r.error.details))
        } else {
          fail(`round ${round}: unexpected error "${r.error.message}"`)
        }
      })
      if (winners.size !== GUESTS) fail(`round ${round}: ${winners.size}/${GUESTS} guests assigned exactly once`)
      for (const [id, team] of losers) if (winners.get(id) !== team) fail(`round ${round}: the second call saw a different team`)

      const { data: stored } = await setup.from('attendees').select('id, team_id').in('id', rows.map((r) => r.id))
      for (const s of stored ?? []) if (winners.get(s.id) !== s.team_id) fail(`round ${round}: stored team differs from the winning call`)

      const after = await counts(setup)
      if (spread(after) > Math.max(1, spreadBefore)) fail(`round ${round}: teams uneven ${after.join('/')}`)
      console.log(`round ${round}: 20 simultaneous calls -> ${winners.size} assigned once, ${losers.size} "already assigned"; teams ${after.join('/')}`)
    }
  } finally {
    if (!keep && created.length) {
      for (const id of created) await rpc(setup, 'admin_remove_attendee', { p_pin: pin, p_attendee_id: id }).catch(() => fail(`couldn't remove test guest ${id}`))
      console.log(`Removed the ${created.length} test guests.`)
    }
  }
  latencies.sort((a, b) => a - b)
  console.log(`assign_team latency: median ${latencies[latencies.length >> 1]} ms, slowest ${latencies[latencies.length - 1]} ms`)
  if (problems) process.exit(1)
  console.log(`PASS  ${ROUNDS} rounds x ${CLIENTS} clients x 20 simultaneous calls: no duplicate assignment, teams stayed even`)
}

main().catch((err) => {
  console.error((err as Error).message)
  process.exit(1)
})
