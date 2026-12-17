import type { PostgrestError } from '@supabase/supabase-js'
import type { AssignResult, Attendee, Team } from './database.types'
import { byName } from './search'
import { getSupabase } from './supabase'

/** Friendly, classified error for the UI. */
export type ApiErrorKind = 'network' | 'bad_pin' | 'already_assigned' | 'duplicate' | 'invalid' | 'unknown'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  /** For already_assigned: the existing team id. */
  readonly teamId?: number
  /** Server HINT and DETAIL, for callers that need more context. */
  readonly hint?: string
  readonly details?: string

  constructor(message: string, kind: ApiErrorKind, teamId?: number, extra: { hint?: string; details?: string } = {}) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.teamId = teamId
    this.hint = extra.hint
    this.details = extra.details
  }
}

export function toApiError(err: PostgrestError | Error | unknown): ApiError {
  if (err instanceof ApiError) return err
  const e = err as Partial<PostgrestError> & { message?: string }
  const msg = e?.message ?? String(err)
  if (e?.hint === 'already_assigned') return new ApiError('Already on a team', 'already_assigned', Number(e.details))
  if (e?.code === '28P01') return new ApiError('Wrong PIN', 'bad_pin')
  if (e?.code === '23505') return new ApiError(msg || 'That name is already on the list', 'duplicate')
  if (e?.code === '22023' || e?.code === 'P0002') {
    return new ApiError(msg, 'invalid', undefined, { hint: e.hint ?? undefined, details: e.details ?? undefined })
  }
  // supabase-js reports fetch failures as an error with no SQLSTATE.
  if (!e?.code && /fetch|network|load failed|timed? ?out/i.test(msg)) {
    return new ApiError("Can't reach the server. Check the connection and try again.", 'network')
  }
  return new ApiError(msg || 'Something went wrong', 'unknown')
}

export async function rpc<T>(promise: PromiseLike<{ data: T | null; error: PostgrestError | null }>): Promise<T> {
  let res: { data: T | null; error: PostgrestError | null }
  try {
    res = await promise
  } catch (err) {
    throw toApiError(err)
  }
  if (res.error) throw toApiError(res.error)
  return res.data as T
}

/* Reads ------------------------------------------------------------------ */

export async function fetchTeams(): Promise<Team[]> {
  return rpc((await getSupabase()).from('teams').select('*').order('sort_order'))
}

export async function fetchAttendees(): Promise<Attendee[]> {
  return rpc((await getSupabase()).from('attendees').select('*').order('name'))
}

export async function fetchAttendee(id: string): Promise<Attendee> {
  return rpc((await getSupabase()).from('attendees').select('*').eq('id', id).single())
}

/* PIN-protected writes ------------------------------------------------- */

export async function verifyPin(pin: string): Promise<boolean> {
  return rpc((await getSupabase()).rpc('verify_admin_pin', { pin }))
}

export async function assignTeam(pin: string, attendeeId: string): Promise<AssignResult> {
  return rpc((await getSupabase()).rpc('assign_team', { p_pin: pin, p_attendee_id: attendeeId }))
}

export async function addWalkin(pin: string, name: string): Promise<Attendee> {
  return rpc((await getSupabase()).rpc('add_walkin', { p_pin: pin, p_name: name }))
}

export async function addAttendees(pin: string, names: string[]): Promise<number> {
  return rpc((await getSupabase()).rpc('admin_import_attendees', { pin, names }))
}

export async function reassign(pin: string, attendeeId: string, teamId: number): Promise<Attendee> {
  return rpc((await getSupabase()).rpc('admin_reassign', { p_pin: pin, p_attendee_id: attendeeId, p_team_id: teamId }))
}

export async function unassign(pin: string, attendeeId: string): Promise<Attendee> {
  return rpc((await getSupabase()).rpc('admin_unassign', { p_pin: pin, p_attendee_id: attendeeId }))
}

export async function resetTeams(pin: string): Promise<number> {
  return rpc((await getSupabase()).rpc('admin_reset_teams', { p_pin: pin }))
}

export async function removeAttendee(pin: string, attendeeId: string): Promise<boolean> {
  return rpc((await getSupabase()).rpc('admin_remove_attendee', { p_pin: pin, p_attendee_id: attendeeId }))
}

export async function renameTeam(pin: string, teamId: number, name: string): Promise<Team> {
  return rpc((await getSupabase()).rpc('admin_rename_team', { p_pin: pin, p_team_id: teamId, p_name: name }))
}

/** attendeeId null clears the team's leader. */
export async function setLeader(pin: string, teamId: number, attendeeId: string | null): Promise<boolean> {
  return rpc((await getSupabase()).rpc('admin_set_leader', { p_pin: pin, p_team_id: teamId, p_attendee_id: attendeeId }))
}

/* Helpers ------------------------------------------------------------- */

export function countByTeam(teams: Team[], attendees: Attendee[]): Map<number, number> {
  const m = new Map<number, number>(teams.map((t) => [t.id, 0]))
  for (const a of attendees) if (a.team_id != null) m.set(a.team_id, (m.get(a.team_id) ?? 0) + 1)
  return m
}

/** Team ids that the next assignment could land on (those at the minimum size). */
export function eligibleTeamIds(teams: Team[], attendees: Attendee[]): Set<number> {
  const counts = countByTeam(teams, attendees)
  const min = Math.min(...counts.values())
  return new Set([...counts].filter(([, n]) => n === min).map(([id]) => id))
}

/** Leader first, then everyone else alphabetically. */
export function membersOf(team: Team, attendees: Attendee[]): Attendee[] {
  const list = attendees.filter((a) => a.team_id === team.id)
  return [...list.filter((a) => a.is_leader), ...list.filter((a) => !a.is_leader).sort(byName)]
}
