import type { Team, TeamScore } from './database.types'

export type Ranked = { team: Team; total: number; byGame: Map<string, number>; rank: number }

/** Teams by total points (ties share a rank: 1, 1, 3). Teams with no scores count as 0. */
export function rankTeams({ teams, scores }: { teams: Team[]; scores: TeamScore[] }): Ranked[] {
  const rows = teams.map((team) => {
    const byGame = new Map<string, number>()
    for (const s of scores) if (s.team_id === team.id) byGame.set(s.game_id, s.points)
    return { team, total: [...byGame.values()].reduce((a, b) => a + b, 0), byGame, rank: 0 }
  })
  rows.sort((a, b) => b.total - a.total || a.team.sort_order - b.team.sort_order)
  rows.forEach((r, i) => (r.rank = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1))
  return rows
}
