/**
 * Phase 6B: Best outfit vote. Embedded Postgres with the real migrations, as anon.
 *
 *   npm run test:db:vote
 */
import { assert, resetWithGuests, startTestDb, TEST_PIN } from './harness'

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
const one = async <T>(sql: string, params: unknown[] = []) => (await c.query(sql, params)).rows[0] as T
type State = { status: string; voters: number; winners: Record<string, { id: string; name: string; votes: number }[]> | null }
const state = async () => (await one<{ s: State }>('select public.vote_public_state() as s')).s
const vote = (voter: string, category: string, nominee: string) => c.query('select public.cast_vote($1, $2, $3)', [voter, category, nominee])
const setStatus = (s: string) => c.query('select public.admin_set_vote_status($1, $2)', [TEST_PIN, s])
const tag = (id: string, g: string | null) => c.query('select public.admin_set_gender($1, $2, $3)', [TEST_PIN, id, g])

try {
  // 6 guests: 0-3 checked in, 4-5 not.
  const ids = await resetWithGuests(c, 6, 'Voter')
  for (const id of ids.slice(0, 4)) await c.query('select public.assign_team($1, $2)', [TEST_PIN, id])
  const [m1, m2, w1, w2, late, late2] = ids
  await tag(m1, 'men')
  await tag(m2, 'men')
  await tag(w1, 'women')
  await tag(w2, 'women')
  await tag(late, 'women')
  assert(/men, women or nothing/.test((await errorOf('select public.admin_set_gender($1, $2, $3)', [TEST_PIN, m1, 'other'])) ?? ''), 'unknown gender refused')
  console.log('PASS  admin tags guests Men / Women')

  // Closed by default.
  assert((await state()).status === 'closed', 'starts closed')
  assert(/isn't open/.test((await errorOf('select public.cast_vote($1, $2, $3)', [m1, 'men', m2])) ?? ''), 'no voting while closed')
  await setStatus('open')

  // Rules.
  assert(/only checked-in guests/.test((await errorOf('select public.cast_vote($1, $2, $3)', [late2, 'men', m1])) ?? ''), 'voter must be checked in')
  assert(/only checked-in guests/.test((await errorOf('select public.cast_vote($1, $2, $3)', ['00000000-0000-0000-0000-000000000000', 'men', m1])) ?? ''), 'unknown voter refused')
  assert(/isn't checked in/.test((await errorOf('select public.cast_vote($1, $2, $3)', [m1, 'women', late])) ?? ''), 'nominee must be checked in')
  assert(/isn't in this category/.test((await errorOf('select public.cast_vote($1, $2, $3)', [m1, 'men', w1])) ?? ''), 'nominee must be in the category')
  assert(/Unknown category/.test((await errorOf('select public.cast_vote($1, $2, $3)', [m1, 'kids', m2])) ?? ''), 'unknown category refused')
  console.log('PASS  vote rules: open only, checked-in voter and nominee, right category')

  // Votes: self-vote allowed; re-voting replaces.
  await vote(m1, 'men', m1) // themself
  await vote(m1, 'men', m2) // changes their mind
  await vote(m2, 'men', m2)
  await vote(w1, 'men', m2)
  await vote(w2, 'men', m1)
  await vote(w1, 'women', w1)
  await vote(w2, 'women', w1)
  await vote(m1, 'women', w2)
  const s = await state()
  assert(s.status === 'open' && s.voters === 4 && s.winners === null, `public state hides winners while open: ${JSON.stringify(s)}`)
  console.log('PASS  self-votes allowed, re-voting replaces, winners hidden while open')

  // Private: no direct reads or writes.
  assert(/permission denied/.test((await errorOf('select * from public.votes')) ?? ''), 'anon cannot read votes')
  assert(/permission denied/.test((await errorOf("insert into public.votes (category, voter_id, nominee_id) values ('men', $1, $1)", [m1])) ?? ''), 'anon cannot insert votes')
  assert(/permission denied/.test((await errorOf('select public.vote_status()')) ?? ''), 'vote_status() is internal')
  console.log('PASS  votes are private: no table access for the public')

  // Admin results.
  type Results = { tallies: { category: string; name: string; votes: number }[]; votes: { id: string; voter: string; nominee: string; category: string }[] }
  const r = (await one<{ r: Results }>('select public.admin_vote_results($1) as r', [TEST_PIN])).r
  assert(r.votes.length === 7, `7 votes after the change of mind, got ${r.votes.length}`)
  const men = r.tallies.filter((t) => t.category === 'men')
  assert(men[0].votes === 3 && men[0].name === 'Voter 02', `men tally: ${JSON.stringify(men)}`)
  assert(r.votes.some((v) => v.voter === 'Voter 01' && v.nominee === 'Voter 02' && v.category === 'men'), 'admin sees who voted for whom')
  console.log('PASS  admin sees tallies and who voted for whom')

  // Reveal: winners, ties included.
  await setStatus('revealed')
  assert(/isn't open/.test((await errorOf('select public.cast_vote($1, $2, $3)', [m2, 'women', w2])) ?? ''), 'no voting after reveal')
  let w = (await state()).winners!
  assert(w.men.length === 1 && w.men[0].name === 'Voter 02' && w.men[0].votes === 3, `men winner: ${JSON.stringify(w.men)}`)
  assert(w.women.length === 1 && w.women[0].name === 'Voter 03', `women winner: ${JSON.stringify(w.women)}`)
  // Make a tie by deleting one vote for Voter 03.
  const del = r.votes.find((v) => v.voter === 'Voter 04' && v.category === 'women')!
  await c.query('select public.admin_delete_vote($1, $2)', [TEST_PIN, del.id])
  w = (await state()).winners!
  assert(w.women.length === 2, `a tie shows both: ${JSON.stringify(w.women)}`)
  console.log('PASS  reveal shows winners (all of them on a tie); admin can delete a vote')

  // Changing someone's category drops votes they got in the other one.
  await tag(m2, 'women')
  const after = (await one<{ r: Results }>('select public.admin_vote_results($1) as r', [TEST_PIN])).r
  assert(!after.votes.some((v) => v.nominee === 'Voter 02' && v.category === 'men'), 'retagged nominee loses votes in the old category')
  // Removing a guest removes their votes.
  await c.query('select public.admin_remove_attendee($1, $2)', [TEST_PIN, m1])
  const gone = (await one<{ r: Results }>('select public.admin_vote_results($1) as r', [TEST_PIN])).r
  assert(!gone.votes.some((v) => v.voter === 'Voter 01' || v.nominee === 'Voter 01'), 'removed guest: votes gone')
  console.log('PASS  retagging and removing guests keep the results consistent')

  // Reset clears votes and closes voting.
  await c.query('select public.admin_reset_event($1, $2)', [TEST_PIN, 'RESET EVENT DATA'])
  const reset = await state()
  assert(reset.status === 'closed' && reset.voters === 0, `reset: ${JSON.stringify(reset)}`)
  console.log('PASS  reset clears votes and closes voting')

  console.log('\nAll vote checks passed.')
} finally {
  await c.end()
  await db.stop()
}
