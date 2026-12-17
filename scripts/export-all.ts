/**
 * After the party: save everything to a local folder.
 *
 *   npm run export                 # -> export/<today>/
 *   npm run export -- D:\party     # somewhere else
 *
 * Writes teams.csv, attendees.csv, matches.csv, standings.csv, photos.csv,
 * summary.json, and every original photo into photos/ (hidden ones into
 * photos/hidden/). Re-running skips photos already downloaded, so it can be
 * resumed after a dropped connection. Needs the admin PIN (for hidden photos).
 */
import { existsSync } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Attendee, Match, Photo, Team } from '../src/lib/database.types'
import { photoFileName } from '../src/lib/photoNames'
import { anonClient, getAdminPin } from './lib/env'
import { BUCKET, mb, pool, rpc, sleep } from './lib/ops'

type Standing = { team_id: number; played: number; wins: number; losses: number; cups_for: number; cups_against: number; cup_diff: number; rank: number; tied: boolean }

const colombo = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : ''

/** CSV cell. A leading = + - @ is neutralised so a spreadsheet never runs a name as a formula. */
function cell(v: unknown): string {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const csv = (header: string[], rows: unknown[][]) => [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'

async function must<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p
  if (error || data == null) throw new Error(`Couldn't read ${what}: ${error?.message ?? 'no data'}`)
  return data
}

async function main() {
  const db = anonClient()
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })
  const out = resolve(process.argv[2] ?? join('export', today))
  const pin = await getAdminPin()
  if (!(await rpc<boolean>(db, 'verify_admin_pin', { pin }))) throw new Error('That PIN is wrong.')

  const [teams, attendees, matches, standings, photos] = await Promise.all([
    must<Team[]>(db.from('teams').select('*').order('sort_order'), 'teams'),
    must<Attendee[]>(db.from('attendees').select('*').order('name'), 'attendees'),
    must<Match[]>(db.from('matches').select('*').order('stage').order('round').order('table_no'), 'matches'),
    rpc<Standing[]>(db, 'beer_pong_standings'),
    rpc<Photo[]>(db, 'admin_list_photos', { p_pin: pin }),
  ])
  const team = new Map(teams.map((t) => [t.id, t]))
  const teamName = (id: number | null) => (id == null ? '' : (team.get(id)?.name ?? ''))
  const leaderName = (id: number) => attendees.find((a) => a.team_id === id && a.is_leader)?.name ?? ''

  await mkdir(join(out, 'photos', 'hidden'), { recursive: true })
  await writeFile(
    join(out, 'teams.csv'),
    csv(['Team', 'Leader', 'Colour', 'Members'], teams.map((t) => [t.name, leaderName(t.id), t.color, attendees.filter((a) => a.team_id === t.id).length])),
  )
  await writeFile(
    join(out, 'attendees.csv'),
    csv(
      ['Name', 'Team', 'Leader', 'Walk-in', 'Checked in (Colombo)'],
      attendees.map((a) => [a.name, teamName(a.team_id), a.is_leader ? 'yes' : '', a.is_walkin ? 'yes' : '', colombo(a.checked_in_at)]),
    ),
  )
  await writeFile(
    join(out, 'matches.csv'),
    csv(
      ['Stage', 'Round', 'Table', 'Team A', 'Team B', 'Cups A', 'Cups B', 'Status'],
      matches.map((m) => [m.stage, m.round, m.table_no, teamName(m.team_a), teamName(m.team_b), m.score_a, m.score_b, m.status]),
    ),
  )
  await writeFile(
    join(out, 'standings.csv'),
    csv(
      ['Rank', 'Team', 'Played', 'Wins', 'Losses', 'Cups for', 'Cups against', 'Cup difference'],
      standings.map((s) => [s.rank, teamName(s.team_id), s.played, s.wins, s.losses, s.cups_for, s.cups_against, s.cup_diff]),
    ),
  )
  const fileOf = (p: Photo) => join(out, 'photos', ...(p.hidden ? ['hidden'] : []), photoFileName(p))
  await writeFile(
    join(out, 'photos.csv'),
    csv(['File', 'Uploaded by', 'Uploaded (Colombo)', 'Hidden', 'Width', 'Height'], photos.map((p) => [fileOf(p).slice(out.length + 1), p.uploader_name, colombo(p.created_at), p.hidden ? 'yes' : '', p.width, p.height])),
  )
  const final = matches.find((m) => m.stage === 'final' && m.status === 'done')
  const champion = final && final.score_a != null && final.score_b != null ? (final.score_a > final.score_b ? final.team_a : final.team_b) : null
  console.log(`Saved CSVs to ${out}`)

  // Photos -------------------------------------------------------------------------
  const base = `${process.env.VITE_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`
  let got = 0
  let skipped = 0
  let bytes = 0
  const failed: string[] = []
  await pool(photos, 6, async (p) => {
    const file = fileOf(p)
    if (existsSync(file) && (await stat(file)).size > 0) {
      skipped++
      return
    }
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const res = await fetch(base + p.path)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const buf = Buffer.from(await res.arrayBuffer())
        await writeFile(file, buf)
        got++
        bytes += buf.length
        if ((got + skipped) % 20 === 0) console.log(`  photos ${got + skipped} / ${photos.length}`)
        return
      } catch (e) {
        if (attempt === 4) failed.push(`${p.path}: ${(e as Error).message}`)
        else await sleep(1000 * attempt)
      }
    }
  })

  const summary = {
    exported_at: new Date().toISOString(),
    project: process.env.VITE_SUPABASE_URL,
    attendees: attendees.length,
    checked_in: attendees.filter((a) => a.team_id != null && !a.is_leader).length,
    matches_played: matches.filter((m) => m.status === 'done').length,
    champions: champion ? teamName(champion) : null,
    photos: photos.length,
    hidden_photos: photos.filter((p) => p.hidden).length,
    photos_downloaded_now: got,
    photos_already_there: skipped,
    failed,
  }
  await writeFile(join(out, 'summary.json'), JSON.stringify(summary, null, 2))
  console.log(`Photos: ${got} downloaded (${mb(bytes)}), ${skipped} already there, ${failed.length} failed.`)
  if (failed.length) {
    console.error('Some photos failed. Run the same command again to fetch just those:\n  ' + failed.join('\n  '))
    process.exit(1)
  }
  console.log(`Done: ${out}`)
}

main().catch((err) => {
  console.error((err as Error).message)
  process.exit(1)
})
