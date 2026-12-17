/**
 * Phase 6A: team names and leaders chosen on the day. Embedded Postgres with
 * the real migrations, called as anon (like the browser).
 *
 *   npm run test:db:teams
 */
import { assert, resetWithGuests, startTestDb, TEST_PIN } from './harness'

const db = await startTestDb()
const c = await db.anonClient()

async function errorOf(sql: string, params: unknown[]): Promise<string | null> {
  try {
    await c.query(sql, params)
    return null
  } catch (e) {
    return (e as Error).message
  }
}
const rows = async <T>(sql: string, params: unknown[] = []) => (await c.query(sql, params)).rows as T[]

try {
  // Fresh project: no leaders, nobody pre-placed.
  const leaders = await rows<{ n: number }>('select count(*)::int as n from public.attendees where is_leader')
  assert(leaders[0].n === 0, 'no leaders before the party')
  const teams = await rows<{ leader: string | null }>('select leader from public.teams')
  assert(teams.length === 5 && teams.every((t) => t.leader === null), '5 teams, no seeded leader')
  console.log('PASS  starts with 5 named teams and no leaders')

  // Rename.
  const renamed = await rows<{ name: string }>('select (public.admin_rename_team($1, 1::smallint, $2)).name', [TEST_PIN, '  Boogie   Wonderland '])
  assert(renamed[0].name === 'Boogie Wonderland', `name is cleaned, got "${renamed[0].name}"`)
  assert(/already has that name/.test((await errorOf('select public.admin_rename_team($1, 2::smallint, $2)', [TEST_PIN, 'boogie wonderland'])) ?? ''), 'duplicate name refused')
  assert(/1 to 40/.test((await errorOf('select public.admin_rename_team($1, 2::smallint, $2)', [TEST_PIN, '   '])) ?? ''), 'blank name refused')
  assert(/1 to 40/.test((await errorOf('select public.admin_rename_team($1, 2::smallint, $2)', [TEST_PIN, 'x'.repeat(41)])) ?? ''), '41 characters refused')
  assert(/not found/i.test((await errorOf('select public.admin_rename_team($1, 99::smallint, $2)', [TEST_PIN, 'Ghosts'])) ?? ''), 'unknown team refused')
  await c.query('select public.admin_rename_team($1, 1::smallint, $2)', [TEST_PIN, 'Boogie Wonderland']) // renaming to itself is fine
  console.log('PASS  rename: cleaned, unique, 1-40 characters')

  // Everyone gets randomised, then a leader is chosen per team.
  const ids = await resetWithGuests(c, 10)
  for (const id of ids) await c.query('select public.assign_team($1, $2)', [TEST_PIN, id])
  const onTeam = async (team: number) => (await rows<{ id: string }>('select id from public.attendees where team_id = $1 order by name', [team])).map((r) => r.id)
  const [a1, a2] = await onTeam(1)
  const [b1] = await onTeam(2)

  assert(/must be on that team/.test((await errorOf('select public.admin_set_leader($1, 1::smallint, $2)', [TEST_PIN, b1])) ?? ''), 'leader from another team refused')
  await c.query('select public.admin_set_leader($1, 1::smallint, $2)', [TEST_PIN, a1])
  await c.query('select public.admin_set_leader($1, 1::smallint, $2)', [TEST_PIN, a2])
  const lead1 = await rows<{ id: string }>('select id from public.attendees where team_id = 1 and is_leader')
  assert(lead1.length === 1 && lead1[0].id === a2, 'setting a new leader replaces the old one')
  await c.query('select public.admin_set_leader($1, 1::smallint, null)', [TEST_PIN])
  assert((await rows('select 1 from public.attendees where team_id = 1 and is_leader')).length === 0, 'null clears the leader')
  console.log('PASS  leader: must be on the team, one per team, can be cleared')

  // A leader who moves or leaves stops being leader; leaders can be removed.
  await c.query('select public.admin_set_leader($1, 1::smallint, $2)', [TEST_PIN, a1])
  await c.query('select public.admin_reassign($1, $2, 1::smallint)', [TEST_PIN, a1])
  assert((await rows<{ is_leader: boolean }>('select is_leader from public.attendees where id = $1', [a1]))[0].is_leader, 'moving to the same team keeps the leader')
  await c.query('select public.admin_reassign($1, $2, 2::smallint)', [TEST_PIN, a1])
  assert(!(await rows<{ is_leader: boolean }>('select is_leader from public.attendees where id = $1', [a1]))[0].is_leader, 'moving teams clears leader')
  await c.query('select public.admin_set_leader($1, 2::smallint, $2)', [TEST_PIN, b1])
  await c.query('select public.admin_unassign($1, $2)', [TEST_PIN, b1])
  assert(!(await rows<{ is_leader: boolean }>('select is_leader from public.attendees where id = $1', [b1]))[0].is_leader, 'unassign clears leader')
  await c.query('select public.admin_reassign($1, $2, 2::smallint)', [TEST_PIN, b1])
  await c.query('select public.admin_set_leader($1, 2::smallint, $2)', [TEST_PIN, b1])
  assert((await rows<{ ok: boolean }>('select public.admin_remove_attendee($1, $2) as ok', [TEST_PIN, b1]))[0].ok, 'a leader can be removed')
  console.log('PASS  a moved, unassigned or removed leader stops being leader')

  // Reset teams clears leaders; anon can't set is_leader directly.
  await c.query('select public.admin_set_leader($1, 1::smallint, $2)', [TEST_PIN, a2])
  await c.query('select public.admin_reset_teams($1)', [TEST_PIN])
  assert((await rows('select 1 from public.attendees where is_leader or team_id is not null')).length === 0, 'reset teams clears teams and leaders')
  assert(/permission denied/.test((await errorOf('update public.attendees set is_leader = true', [])) ?? ''), 'anon cannot write is_leader')
  assert(/permission denied/.test((await errorOf("update public.teams set name = 'x'", [])) ?? ''), 'anon cannot rename directly')
  console.log('PASS  reset clears leaders; no direct writes')

  // The 0012 conversion: a project set up the old way (leaders pre-placed by
  // name) turns them into ordinary guests, and re-running 0012 keeps real leaders.
  await db.admin.query("update public.teams set leader = 'Old Lead' where id = 3")
  await db.admin.query("insert into public.attendees (name, team_id, is_leader) values ('Old Lead', 3, true)")
  const { readFileSync } = await import('node:fs')
  const m12 = readFileSync(new URL('../../supabase/migrations/0012_team_names_leaders.sql', import.meta.url), 'utf8')
  await db.admin.query(m12)
  const old = (await db.admin.query("select team_id, is_leader from public.attendees where name = 'Old Lead'")).rows[0]
  assert(old.team_id === null && !old.is_leader, 'pre-placed leader becomes an ordinary guest')
  for (const id of ids.slice(0, 3)) await c.query('select public.assign_team($1, $2)', [TEST_PIN, id])
  const someone = (await rows<{ id: string; team_id: number }>('select id, team_id from public.attendees where team_id is not null limit 1'))[0]
  await c.query('select public.admin_set_leader($1, $2::smallint, $3)', [TEST_PIN, someone.team_id, someone.id])
  await db.admin.query(m12)
  assert((await rows<{ is_leader: boolean }>('select is_leader from public.attendees where id = $1', [someone.id]))[0].is_leader, 're-running 0012 keeps leaders chosen on the day')
  console.log('PASS  0012 converts old pre-set leaders and is safe to re-run')

  console.log('\nAll team name and leader checks passed.')
} finally {
  await c.end()
  await db.stop()
}
