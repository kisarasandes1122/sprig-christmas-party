/**
 * Balance simulation on a real (embedded) Postgres running our migrations.
 *
 * For every total headcount N = 20..30 (everyone, leaders included, is randomised), 200 runs:
 * guests check in in random order via assign_team (as the anon role, like the
 * kiosk). After EVERY check-in, max team size - min team size must be <= 1.
 * Also checks the acceptance splits and the "spin twice" rule.
 *
 *   npm run test:db:simulate              # 200 runs per N
 *   npm run test:db:simulate -- 20        # quicker: 20 runs per N
 */
import { assert, resetWithGuests, shuffle, spread, startTestDb, teamCounts, TEST_PIN } from './harness'

const RUNS = Number(process.argv[2] ?? 200)
const db = await startTestDb()
const c = await db.anonClient()
const started = Date.now()

try {
  // Spin twice for the same person never changes their team ---------------
  {
    const [id] = await resetWithGuests(c, 1)
    const first = await c.query('select public.assign_team($1, $2) as r', [TEST_PIN, id])
    const teamId = first.rows[0].r.team.id
    for (let i = 0; i < 3; i++) {
      try {
        await c.query('select public.assign_team($1, $2)', [TEST_PIN, id])
        assert(false, 'second assign_team should raise')
      } catch (e) {
        const err = e as { message: string; detail?: string; hint?: string }
        assert(err.message === 'already assigned', `unexpected error: ${err.message}`)
        assert(err.detail === String(teamId), 'DETAIL carries the existing team id')
        assert(err.hint === 'already_assigned', 'HINT is already_assigned')
      }
    }
    const after = await c.query('select team_id from public.attendees where id = $1', [id])
    assert(after.rows[0].team_id === teamId, 'team unchanged after repeated spins')
    console.log('PASS  spinning twice never changes the team')
  }

  // Wrong PIN is rejected ---------------------------------------------------
  {
    const [id] = await resetWithGuests(c, 1)
    let rejected = false
    try {
      await c.query('select public.assign_team($1, $2)', ['wrong-pin', id])
    } catch {
      rejected = true
    }
    assert(rejected, 'assign_team rejects a wrong PIN')
    console.log('PASS  assign_team rejects a wrong PIN')
  }

  // Balance simulation --------------------------------------------------------
  const finals = new Map<number, Map<string, number>>()
  let checks = 0
  for (let total = 20; total <= 30; total++) {
    const tally = new Map<string, number>()
    for (let run = 0; run < RUNS; run++) {
      const ids = shuffle(await resetWithGuests(c, total))
      const start = await teamCounts(c)
      assert(start.every((n) => n === 0), `run starts at 0/0/0/0/0, got ${start}`)
      for (const id of ids) {
        const { rows } = await c.query('select public.assign_team($1, $2) as r', [TEST_PIN, id])
        const r = rows[0].r as { team: { id: number }; eligible_team_ids: number[]; counts_before: Record<string, number> }
        const min = Math.min(...Object.values(r.counts_before))
        assert(r.eligible_team_ids.includes(r.team.id), 'chosen team is eligible')
        assert(r.counts_before[String(r.team.id)] === min, 'chosen team had the minimum count')
        const counts = await teamCounts(c)
        assert(spread(counts) <= 1, `N=${total} run ${run}: spread ${spread(counts)} with counts ${counts}`)
        checks++
      }
      const final = (await teamCounts(c)).sort((a, b) => b - a)
      assert(final.reduce((a, b) => a + b, 0) === total, `N=${total}: everyone assigned`)
      const key = final.join('/')
      tally.set(key, (tally.get(key) ?? 0) + 1)
    }
    finals.set(total, tally)
    console.log(`PASS  N=${total}: ${RUNS} runs, final split ${[...tally.keys()].join(', ')}`)
  }

  // Acceptance splits ---------------------------------------------------------
  const only = (n: number) => [...finals.get(n)!.keys()]
  assert(only(30).length === 1 && only(30)[0] === '6/6/6/6/6', `30 -> ${only(30)}`)
  assert(only(27).length === 1 && only(27)[0] === '6/6/5/5/5', `27 -> ${only(27)}`)
  assert(only(25).length === 1 && only(25)[0] === '5/5/5/5/5', `25 -> ${only(25)}`)
  console.log('PASS  30 -> 6/6/6/6/6, 27 -> 6/6/5/5/5, 25 -> 5/5/5/5/5')

  // Every team gets used as the random pick (not always the first eligible).
  {
    const ids = await resetWithGuests(c, 5)
    const firstPicks = new Set<number>()
    for (let i = 0; i < 40; i++) {
      await c.query('select public.admin_unassign($1, $2)', [TEST_PIN, ids[0]])
      const { rows } = await c.query('select public.assign_team($1, $2) as r', [TEST_PIN, ids[0]])
      firstPicks.add(rows[0].r.team.id)
    }
    assert(firstPicks.size === 5, `random pick covers all 5 teams, got ${[...firstPicks]}`)
    console.log('PASS  random pick spreads across all eligible teams')
  }

  console.log(`\nAll balance checks passed (${checks} check-ins verified, ${((Date.now() - started) / 1000).toFixed(1)} s).`)
} finally {
  await db.stop()
}
