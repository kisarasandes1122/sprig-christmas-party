/**
 * Concurrency test on a real (embedded) Postgres: 10 separate connections fire
 * assign_team at the same moment, repeated over many rounds.
 *
 * Each round: 10 unassigned guests; every guest is spun from TWO connections
 * at once (20 simultaneous calls), simulating a double-tap / retry race.
 * Asserts: exactly one success per guest, the rest "already assigned",
 * nobody's team changes, and balance (spread <= 1) holds.
 *
 *   npm run test:db:concurrency
 */
import type pg from 'pg'
import { assert, resetWithGuests, spread, startTestDb, teamCounts, TEST_PIN } from './harness'

const ROUNDS = Number(process.argv[2] ?? 50)
const CONNECTIONS = 10

const db = await startTestDb()
const setup = await db.anonClient()
const conns: pg.Client[] = []
for (let i = 0; i < CONNECTIONS; i++) conns.push(await db.anonClient())

try {
  for (let round = 0; round < ROUNDS; round++) {
    // Vary the starting point so rounds begin from unbalanced-looking states too.
    const pre = round % 5
    const ids = await resetWithGuests(setup, pre + 10)
    for (const id of ids.slice(0, pre)) await setup.query('select public.assign_team($1, $2)', [TEST_PIN, id])
    const targets = ids.slice(pre)

    // 20 calls: each target twice, on different connections, all at once.
    const calls = targets.flatMap((id, i) => [
      { id, conn: conns[i % CONNECTIONS] },
      { id, conn: conns[(i + 5) % CONNECTIONS] },
    ])
    const results = await Promise.allSettled(
      calls.map(({ id, conn }) => conn.query('select public.assign_team($1, $2) as r', [TEST_PIN, id])),
    )

    const winners = new Map<string, number>()
    results.forEach((res, i) => {
      const { id } = calls[i]
      if (res.status === 'fulfilled') {
        assert(!winners.has(id), `round ${round}: ${id} assigned twice`)
        winners.set(id, res.value.rows[0].r.team.id)
      } else {
        const err = res.reason as { message: string; detail?: string }
        assert(err.message === 'already assigned', `round ${round}: unexpected error ${err.message}`)
      }
    })
    assert(winners.size === targets.length, `round ${round}: every guest assigned exactly once (${winners.size}/${targets.length})`)

    // Losers saw the winner's team in DETAIL; DB agrees with the winning call.
    const { rows } = await setup.query<{ id: string; team_id: number }>(
      'select id, team_id from public.attendees where id = any($1)',
      [targets],
    )
    for (const r of rows) assert(winners.get(r.id) === r.team_id, `round ${round}: stored team matches the winning call`)

    const counts = await teamCounts(setup)
    assert(spread(counts) <= 1, `round ${round}: spread ${spread(counts)} with ${counts}`)
  }
  console.log(
    `PASS  ${ROUNDS} rounds x ${CONNECTIONS} connections x 20 simultaneous calls: no duplicate assignment, balance held`,
  )
} finally {
  await db.stop()
}
