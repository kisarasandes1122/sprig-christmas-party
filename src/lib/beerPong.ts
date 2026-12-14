import type { Attendee, Match, MatchStatus, Standing, Team } from './database.types'
import { getSupabase } from './supabase'
import { fetchAttendees, fetchTeams, toApiError } from './teamsApi'

/* Data ------------------------------------------------------------------ */

export type BeerPongData = {
  teams: Team[]
  matches: Match[]
  standings: Standing[]
  attendees: Attendee[]
}

async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw toApiError(error)
  return data as T
}

export async function fetchBeerPong(): Promise<BeerPongData> {
  const supabase = await getSupabase()
  const [teams, matches, standings, attendees] = await Promise.all([
    fetchTeams(),
    unwrap(supabase.from('matches').select('*').order('round').order('table_no')),
    unwrap(supabase.rpc('beer_pong_standings')),
    fetchAttendees(),
  ])
  return { teams, matches, standings, attendees }
}

/* Admin writes (PIN re-checked server-side) ------------------------------ */

export const generateSchedule = async (pin: string, force = false) =>
  unwrap((await getSupabase()).rpc('generate_group_schedule', { p_pin: pin, p_force: force }))

export const setMatchStatus = async (pin: string, matchId: string, status: MatchStatus) =>
  unwrap((await getSupabase()).rpc('set_match_status', { p_pin: pin, p_match_id: matchId, p_status: status }))

export const recordResult = async (pin: string, matchId: string, a: number, b: number, overtime = false) =>
  unwrap((await getSupabase()).rpc('record_result', { p_pin: pin, p_match_id: matchId, p_score_a: a, p_score_b: b, p_overtime: overtime }))

export const generateFinal = async (pin: string, opts: { force?: boolean; teamA?: number; teamB?: number } = {}) =>
  unwrap(
    (await getSupabase()).rpc('generate_final', {
      p_pin: pin,
      p_force: opts.force ?? false,
      ...(opts.teamA != null && opts.teamB != null ? { p_team_a: opts.teamA, p_team_b: opts.teamB } : {}),
    }),
  )

/* Derived views ---------------------------------------------------------- */

export type Round = { round: number; matches: Match[]; bye: number | null }

/** Group-stage rounds with the team that sits out each one. */
export function groupRounds(teams: Team[], matches: Match[]): Round[] {
  const byRound = new Map<number, Match[]>()
  for (const m of matches) if (m.stage === 'group') byRound.set(m.round, [...(byRound.get(m.round) ?? []), m])
  return [...byRound.entries()]
    .sort(([a], [b]) => a - b)
    .map(([round, ms]) => {
      const playing = new Set(ms.flatMap((m) => [m.team_a, m.team_b]))
      const bye = teams.find((t) => !playing.has(t.id))?.id ?? null
      return { round, matches: [...ms].sort((a, b) => (a.table_no ?? 0) - (b.table_no ?? 0)), bye }
    })
}

export const finalMatch = (matches: Match[]) => matches.find((m) => m.stage === 'final') ?? null

export function groupComplete(matches: Match[]): boolean {
  const g = matches.filter((m) => m.stage === 'group')
  return g.length > 0 && g.every((m) => m.status === 'done')
}

const order = (a: Match, b: Match) => a.round - b.round || (a.table_no ?? 0) - (b.table_no ?? 0)

/** Matches on the tables now, and the next ones to call up (one per free table). */
export function nowAndNext(matches: Match[]): { now: Match[]; next: Match[] } {
  const now = matches.filter((m) => m.status === 'live').sort(order)
  const waiting = matches.filter((m) => m.status === 'scheduled' && m.team_a && m.team_b).sort(order)
  return { now, next: waiting.slice(0, Math.max(1, 2 - now.length)) }
}

export function winnerOf(m: Match): number | null {
  if (m.status !== 'done' || m.score_a == null || m.score_b == null) return null
  return m.score_a > m.score_b ? m.team_a : m.team_b
}

export const MAX_CUPS = 10

/** Mirrors the server rules in record_result, so mistakes are caught before saving. */
export function scoreProblem(a: number, b: number, overtime: boolean): string | null {
  if (a === b) return 'No ties: one team must win.'
  const hi = Math.max(a, b)
  if (!overtime && hi !== MAX_CUPS) return `The winner needs exactly ${MAX_CUPS} cups (or tick overtime).`
  if (overtime && hi < MAX_CUPS) return `In overtime the winner still needs ${MAX_CUPS} or more.`
  return null
}
