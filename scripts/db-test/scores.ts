/**
 * Phase 6C: team scoreboard. Embedded Postgres with the real migrations, as anon.
 *
 *   npm run test:db:scores
 */
import { assert, startTestDb, TEST_PIN } from './harness'

const db = await startTestDb()
const c = await db.anonClient()

async function errorOf(sql: string, params: unknown[] = []): Promise<string | null> {
  try {
    await c.query(sql, params)
    return null
  } catch (e) {
    return (e as Error).message
  }
}
const set = (game: string, team: number, points: number | null) =>
  c.query('select public.admin_set_score($1, $2, $3::smallint, $4)', [TEST_PIN, game, team, points])

try {
  const games = (await c.query<{ id: string }>('select id from public.games order by sort_order')).rows.map((g) => g.id)
  assert(games.join() === 'guess_the_link,categories,gk_trivia,bingo,beer_pong', `games: ${games}`)
  console.log('PASS  5 games, public can read them')

  await set('bingo', 1, 12)
  await set('bingo', 1, 15) // correction replaces
  await set('gk_trivia', 1, 8)
  await set('gk_trivia', 2, 30)
  const totals = (await c.query<{ team_id: number; total: number }>('select team_id, sum(points)::int as total from public.team_scores group by team_id order by team_id')).rows
  assert(totals[0].total === 23 && totals[1].total === 30, `totals: ${JSON.stringify(totals)}`)
  console.log('PASS  scores upsert per game and team; totals add up')

  assert(/0 to 999/.test((await errorOf('select public.admin_set_score($1, $2, 1::smallint, -1)', [TEST_PIN, 'bingo'])) ?? ''), 'negative refused')
  assert(/0 to 999/.test((await errorOf('select public.admin_set_score($1, $2, 1::smallint, 1000)', [TEST_PIN, 'bingo'])) ?? ''), '1000 refused')
  assert(/0 to 999/.test((await errorOf('select public.admin_set_score($1, $2, 1::smallint, null)', [TEST_PIN, 'bingo'])) ?? ''), 'null refused')
  assert(/Game not found/.test((await errorOf('select public.admin_set_score($1, $2, 1::smallint, 5)', [TEST_PIN, 'darts'])) ?? ''), 'unknown game refused')
  assert(/Team not found/.test((await errorOf('select public.admin_set_score($1, $2, 99::smallint, 5)', [TEST_PIN, 'bingo'])) ?? ''), 'unknown team refused')
  console.log('PASS  points 0-999 on known games and teams only')

  assert(/permission denied/.test((await errorOf("insert into public.team_scores (game_id, team_id, points) values ('bingo', 3, 999)")) ?? ''), 'anon cannot insert scores')
  assert(/permission denied/.test((await errorOf('update public.team_scores set points = 999')) ?? ''), 'anon cannot update scores')
  assert(/permission denied/.test((await errorOf("update public.games set name = 'x'")) ?? ''), 'anon cannot rename games')
  console.log('PASS  no direct writes')

  const pub = (await db.admin.query("select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('team_scores', 'teams')")).rowCount
  assert(pub === 2, 'team_scores and teams are on realtime')
  console.log('PASS  scores and team names are live (realtime)')

  await c.query('select public.admin_reset_event($1, $2)', [TEST_PIN, 'RESET EVENT DATA'])
  assert((await c.query('select 1 from public.team_scores')).rowCount === 0, 'reset clears scores')
  assert((await c.query('select 1 from public.games')).rowCount === 5, 'reset keeps the games')
  console.log('PASS  reset clears scores, keeps games')

  console.log('\nAll score checks passed.')
} finally {
  await c.end()
  await db.stop()
}
