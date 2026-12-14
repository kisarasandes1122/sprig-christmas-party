/**
 * Beer pong SQL tests on a real (embedded) Postgres with our migrations.
 * Calls run as the anon role, like the browser.
 *
 *   npm run test:db:beer-pong
 *
 * Hand-checked fixture (teams 1..5 = Kaush, Chris, Sajith, Lihini, Salmi):
 *
 *   1v2 10-3   1v3 10-5   1v4 7-10   1v5 10-2   2v3 10-8
 *   2v4 10-6   2v5 4-10   3v4 10-9   3v5 10-1   4v5 10-7
 *
 *   team  W  L  CF  CA  diff
 *   1     3  1  37  20  +17   -> 1st
 *   3     2  2  33  30   +3   -> 2nd
 *   4     2  2  35  34   +1   -> 3rd
 *   2     2  2  27  34   -7   -> 4th
 *   5     1  3  20  34  -14   -> 5th        Final: 1 v 3
 */
import { assert, startTestDb, TEST_PIN } from './harness'

type Row = { id: string; round: number; table_no: number; team_a: number; team_b: number; stage: string; status: string }
type Standing = { team_id: number; played: number; wins: number; losses: number; cups_for: number; cups_against: number; cup_diff: number; rank: number; tied: boolean }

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

const schedule = async () => (await c.query<Row>('select * from public.matches order by round, table_no')).rows
const standings = async () => (await c.query<Standing>('select * from public.beer_pong_standings()')).rows

async function play(results: Record<string, [number, number]>) {
  for (const m of (await schedule()).filter((m) => m.stage === 'group')) {
    const lo = Math.min(m.team_a, m.team_b)
    const hi = Math.max(m.team_a, m.team_b)
    const r = results[`${lo}v${hi}`]
    assert(r, `no fixture result for ${lo}v${hi}`)
    const [a, b] = m.team_a === lo ? r : [r[1], r[0]]
    await c.query('select public.record_result($1, $2, $3, $4)', [TEST_PIN, m.id, a, b])
  }
}

try {
  // Security -------------------------------------------------------------
  await expectError('select public.generate_group_schedule($1)', ['wrong'], /PIN|admin/i, 'wrong PIN')
  await expectError("insert into public.matches (stage, team_a, team_b) values ('group', 1, 2)", [], /permission denied/i, 'anon direct insert')
  console.log('PASS  wrong PIN and direct writes are rejected')

  // Schedule ---------------------------------------------------------------
  const created = (await c.query('select public.generate_group_schedule($1) as n', [TEST_PIN])).rows[0].n
  const rows = await schedule()
  assert(created === 10 && rows.length === 10, `10 matches, got ${rows.length}`)
  const pairs = new Set(rows.map((m) => [m.team_a, m.team_b].sort().join('v')))
  assert(pairs.size === 10, 'all 10 pairings distinct')
  const rounds = new Map<number, Row[]>()
  for (const m of rows) rounds.set(m.round, [...(rounds.get(m.round) ?? []), m])
  assert(rounds.size === 5, '5 rounds')
  const byes = new Map<number, number>()
  for (const [round, ms] of rounds) {
    assert(ms.length === 2, `round ${round} has 2 matches`)
    assert(ms.map((m) => m.table_no).sort().join() === '1,2', `round ${round} uses tables 1 and 2`)
    const playing = new Set(ms.flatMap((m) => [m.team_a, m.team_b]))
    assert(playing.size === 4, `round ${round}: nobody plays twice`)
    const bye = [1, 2, 3, 4, 5].find((t) => !playing.has(t))!
    byes.set(bye, (byes.get(bye) ?? 0) + 1)
  }
  for (const t of [1, 2, 3, 4, 5]) {
    const games = rows.filter((m) => m.team_a === t || m.team_b === t).length
    assert(games === 4, `team ${t} plays 4 games`)
    assert(byes.get(t) === 1, `team ${t} has exactly 1 bye`)
  }
  assert(rows.every((m) => m.stage === 'group' && m.status === 'scheduled'), 'all group + scheduled')
  console.log('PASS  schedule: 10 distinct pairings, 5 rounds x 2 tables, 4 games + 1 bye each')

  await expectError('select public.generate_group_schedule($1)', [TEST_PIN], /already exists/, 'idempotent')
  await c.query('select public.generate_group_schedule($1, true)', [TEST_PIN])
  assert((await schedule()).length === 10, 'force regenerates 10')
  console.log('PASS  schedule refuses to overwrite without force; force regenerates')

  // Score validation ---------------------------------------------------------
  const m0 = (await schedule())[0]
  await expectError('select public.record_result($1, $2, 5, 5)', [TEST_PIN, m0.id], /No ties/, 'tie')
  await expectError('select public.record_result($1, $2, 10, 10)', [TEST_PIN, m0.id], /No ties/, '10-10')
  await expectError('select public.record_result($1, $2, 9, 8)', [TEST_PIN, m0.id], /exactly 10/, '9-8')
  await expectError('select public.record_result($1, $2, 12, 9)', [TEST_PIN, m0.id], /exactly 10/, '12-9 without overtime')
  await expectError('select public.record_result($1, $2, -1, 10)', [TEST_PIN, m0.id], /0 or more|check/, 'negative')
  await c.query('select public.record_result($1, $2, 12, 9, true)', [TEST_PIN, m0.id])
  await expectError('select public.set_match_status($1, $2, $3)', [TEST_PIN, (await schedule())[1].id, 'done'], /Enter the score/, 'done without score')
  await c.query('select public.set_match_status($1, $2, $3)', [TEST_PIN, (await schedule())[1].id, 'live'])
  assert((await schedule())[1].status === 'live', 'live status set')
  console.log('PASS  results: ties, non-10 winners, negatives rejected; overtime allowed with the flag; live status')

  // Hand-checked standings --------------------------------------------------
  await c.query('select public.generate_group_schedule($1, true)', [TEST_PIN])
  const fixture: Record<string, [number, number]> = {
    '1v2': [10, 3], '1v3': [10, 5], '1v4': [7, 10], '1v5': [10, 2], '2v3': [10, 8],
    '2v4': [10, 6], '2v5': [4, 10], '3v4': [10, 9], '3v5': [10, 1], '4v5': [10, 7],
  }
  // Play all but one, then check the Final is refused.
  const groupRows = await schedule()
  await play(fixture)
  const last = groupRows[groupRows.length - 1]
  await c.query('select public.set_match_status($1, $2, $3)', [TEST_PIN, last.id, 'live'])
  await expectError('select public.generate_final($1)', [TEST_PIN], /must be finished/, 'final too early')
  assert(!(await schedule()).some((m) => m.stage === 'final'), 'no final yet')
  await c.query('select public.set_match_status($1, $2, $3)', [TEST_PIN, last.id, 'done'])

  const s = await standings()
  const expected = [
    { team_id: 1, wins: 3, losses: 1, cups_for: 37, cups_against: 20, cup_diff: 17, rank: 1 },
    { team_id: 3, wins: 2, losses: 2, cups_for: 33, cups_against: 30, cup_diff: 3, rank: 2 },
    { team_id: 4, wins: 2, losses: 2, cups_for: 35, cups_against: 34, cup_diff: 1, rank: 3 },
    { team_id: 2, wins: 2, losses: 2, cups_for: 27, cups_against: 34, cup_diff: -7, rank: 4 },
    { team_id: 5, wins: 1, losses: 3, cups_for: 20, cups_against: 34, cup_diff: -14, rank: 5 },
  ]
  expected.forEach((e, i) => {
    const got = s[i]
    for (const [k, v] of Object.entries(e)) assert(got[k as keyof Standing] === v, `row ${i} ${k}: expected ${v}, got ${got[k as keyof Standing]}`)
    assert(got.played === 4 && !got.tied, `row ${i} played 4, not tied`)
  })
  console.log('PASS  standings match the hand-checked table')

  const fin = (await c.query('select to_jsonb(public.generate_final($1)) as f', [TEST_PIN])).rows[0].f
  assert(fin.team_a === 1 && fin.team_b === 3 && fin.stage === 'final' && fin.table_no === 1 && fin.round === 6, `final 1 v 3 on table 1, got ${JSON.stringify(fin)}`)
  await expectError('select public.generate_final($1)', [TEST_PIN], /already exists/, 'final idempotent')
  const finalId = fin.id as string
  await c.query('select public.record_result($1, $2, 8, 10)', [TEST_PIN, finalId])
  const finalRow = (await schedule()).find((m) => m.stage === 'final')!
  assert(finalRow.status === 'done', 'final recorded')
  assert((await standings())[0].team_id === 1, 'the Final does not change group standings')
  console.log('PASS  Final only after all group games; top 2 = teams 1 and 3; result recorded')

  // Editing a mistaken score recalculates standings.
  const m35 = (await schedule()).find((m) => m.stage === 'group' && [m.team_a, m.team_b].sort().join() === '3,5')!
  const [a, b] = m35.team_a === 3 ? [10, 3] : [3, 10]
  await c.query('select public.record_result($1, $2, $3, $4)', [TEST_PIN, m35.id, a, b])
  // Now team 3: CA 32, diff +1, equal with team 4 (+1). Two-way tie -> head-to-head (3 beat 4 10-9),
  // even though team 4 has more cups for (35 vs 33).
  const s2 = await standings()
  assert(s2[1].team_id === 3 && s2[1].cup_diff === 1 && s2[2].team_id === 4 && s2[2].cup_diff === 1, `h2h order: ${JSON.stringify(s2.slice(1, 3))}`)
  assert(s2[1].rank === 2 && s2[2].rank === 3 && !s2[1].tied, 'h2h resolves the tie')
  console.log('PASS  edited score recalculates; two-way tie broken by head-to-head before cups for')

  // Total deadlock: everyone beats the next two teams 10-5 -> all 2-2, diff 0, 30 cups.
  await c.query('select public.generate_group_schedule($1, true)', [TEST_PIN])
  const cyc: Record<string, [number, number]> = {}
  for (let t = 1; t <= 5; t++) {
    for (const step of [1, 2]) {
      const o = ((t - 1 + step) % 5) + 1
      const lo = Math.min(t, o)
      const hi = Math.max(t, o)
      cyc[`${lo}v${hi}`] = t === lo ? [10, 5] : [5, 10]
    }
  }
  await play(cyc)
  const s3 = await standings()
  assert(s3.every((r) => r.rank === 1 && r.tied && r.wins === 2 && r.cup_diff === 0), 'five-way tie flagged')
  await expectError('select public.generate_final($1)', [TEST_PIN], /choose the two finalists/, 'needs decision')
  await expectError('select public.generate_final($1, false, 2, 2)', [TEST_PIN], /two different teams/, 'same team twice')
  const picked = (await c.query('select to_jsonb(public.generate_final($1, false, 4, 2)) as f', [TEST_PIN])).rows[0].f
  assert(picked.team_a === 4 && picked.team_b === 2, 'admin picks the finalists when tied')
  console.log('PASS  unbreakable tie is flagged and the admin must choose the finalists')

  // Three-way tie at the cut: ranks 1, 2, 2, 2 -> rank 1 must be included.
  await c.query('select public.generate_group_schedule($1, true)', [TEST_PIN])
  // Team 1 beats everyone 10-0; teams 2,3,4 beat each other in a cycle 10-0 and beat team 5 10-0.
  const cut: Record<string, [number, number]> = {
    '1v2': [10, 0], '1v3': [10, 0], '1v4': [10, 0], '1v5': [10, 0],
    '2v3': [10, 0], '3v4': [10, 0], '2v4': [0, 10],
    '2v5': [10, 0], '3v5': [10, 0], '4v5': [10, 0],
  }
  await play(cut)
  const s4 = await standings()
  assert(s4[0].team_id === 1 && s4[0].rank === 1 && !s4[0].tied, 'team 1 clear first')
  assert(s4.slice(1, 4).every((r) => r.rank === 2 && r.tied), 'three-way tie for 2nd (h2h not used for 3)')
  await expectError('select public.generate_final($1, false, 2, 3)', [TEST_PIN], /ranked first/, 'must include first')
  const f4 = (await c.query('select to_jsonb(public.generate_final($1, false, 1, 3)) as f', [TEST_PIN])).rows[0].f
  assert(f4.team_a === 1 && f4.team_b === 3, 'first + chosen runner-up')
  console.log('PASS  three-way tie for 2nd needs a decision, and the clear leader must be in the Final')

  console.log('\nAll beer pong checks passed.')
} finally {
  await db.stop()
}
