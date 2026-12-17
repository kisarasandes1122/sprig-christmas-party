import type { Game, Team, TeamScore } from './database.types'
import { getSupabase } from './supabase'
import { rpc } from './teamsApi'

export type Scoreboard = { teams: Team[]; games: Game[]; scores: TeamScore[] }

export async function fetchScoreboard(): Promise<Scoreboard> {
  const db = await getSupabase()
  const [teams, games, scores] = await Promise.all([
    rpc(db.from('teams').select('*').order('sort_order')),
    rpc(db.from('games').select('*').order('sort_order')),
    rpc(db.from('team_scores').select('*')),
  ])
  return { teams, games, scores }
}

export async function setScore(pin: string, gameId: string, teamId: number, points: number): Promise<TeamScore> {
  return rpc((await getSupabase()).rpc('admin_set_score', { p_pin: pin, p_game_id: gameId, p_team_id: teamId, p_points: points }))
}
