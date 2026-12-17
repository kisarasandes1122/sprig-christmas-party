import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Team, TeamScore } from './database.types'
import { rankTeams } from './scoreboard'

const team = (id: number): Team => ({ id, name: `T${id}`, leader: null, color: '#000000', sort_order: id })
const score = (game_id: string, team_id: number, points: number): TeamScore => ({ game_id, team_id, points, updated_at: '' })

test('rankTeams sums every game and sorts by total', () => {
  const r = rankTeams({ teams: [team(1), team(2), team(3)], scores: [score('bingo', 1, 5), score('gk', 1, 5), score('bingo', 2, 12)] })
  assert.deepEqual(r.map((x) => [x.team.id, x.total, x.rank]), [[2, 12, 1], [1, 10, 2], [3, 0, 3]])
  assert.equal(r[1].byGame.get('gk'), 5)
})

test('rankTeams gives tied teams the same rank', () => {
  const r = rankTeams({ teams: [team(1), team(2), team(3)], scores: [score('a', 1, 7), score('a', 2, 7), score('a', 3, 1)] })
  assert.deepEqual(r.map((x) => x.rank), [1, 1, 3])
})
