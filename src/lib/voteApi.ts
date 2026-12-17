import type { Attendee, Gender, VotePublicState, VoteResults, VoteStatus } from './database.types'
import { getSupabase } from './supabase'
import { rpc } from './teamsApi'

export const CATEGORIES: { id: Gender; title: string }[] = [
  { id: 'men', title: 'Best outfit: Men' },
  { id: 'women', title: 'Best outfit: Women' },
]

/* Public ------------------------------------------------------------- */

export async function fetchVoteState(): Promise<VotePublicState> {
  return rpc((await getSupabase()).rpc('vote_public_state'))
}

export async function castVote(voterId: string, category: Gender, nomineeId: string): Promise<void> {
  await rpc((await getSupabase()).rpc('cast_vote', { p_voter_id: voterId, p_category: category, p_nominee_id: nomineeId }))
}

/* Admin (PIN) --------------------------------------------------------- */

export async function setGender(pin: string, attendeeId: string, gender: Gender | null): Promise<Attendee> {
  return rpc((await getSupabase()).rpc('admin_set_gender', { p_pin: pin, p_attendee_id: attendeeId, p_gender: gender }))
}

export async function setVoteStatus(pin: string, status: VoteStatus): Promise<VoteStatus> {
  return rpc((await getSupabase()).rpc('admin_set_vote_status', { p_pin: pin, p_status: status }))
}

export async function fetchVoteResults(pin: string): Promise<VoteResults> {
  return rpc((await getSupabase()).rpc('admin_vote_results', { p_pin: pin }))
}

export async function deleteVote(pin: string, voteId: string): Promise<boolean> {
  return rpc((await getSupabase()).rpc('admin_delete_vote', { p_pin: pin, p_vote_id: voteId }))
}

/* This device: who I am and what I picked (never sent anywhere else). */

const VOTER_KEY = 'sprig-voter'
const PICKS_KEY = 'sprig-votes'

export type MyPicks = Partial<Record<Gender, string>>

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : null
  } catch {
    return null
  }
}
function write(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: works for this visit only */
  }
}

export const loadVoter = () => read<string>(VOTER_KEY)
export const loadPicks = () => read<MyPicks>(PICKS_KEY) ?? {}
export function saveVoter(id: string | null) {
  write(VOTER_KEY, id)
  write(PICKS_KEY, null) // picks belong to one person
}
export const savePicks = (picks: MyPicks) => write(PICKS_KEY, picks)
