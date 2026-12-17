import { useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { fetchBeerPong } from '../../lib/beerPong'
import type { Game, Team } from '../../lib/database.types'
import { rankTeams } from '../../lib/scoreboard'
import { fetchScoreboard, setScore } from '../../lib/scoresApi'
import { toApiError } from '../../lib/teamsApi'

type Props = { pin: string; lock: () => void }

const HINTS: Record<string, string> = {
  bingo: 'Number of tasks crossed off (max 25 per card).',
  beer_pong: 'Points for the tournament; the current place is shown in each cell.',
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`

export function AdminScores({ pin, lock }: Props) {
  const board = useLiveQuery(fetchScoreboard, ['team_scores', 'teams'])
  const pong = useLiveQuery(fetchBeerPong, ['matches'])
  const [error, setError] = useState<string | null>(null)
  const data = board.data
  const ranked = data ? rankTeams(data) : []
  const place = new Map((pong.data?.standings ?? []).filter((s) => s.played > 0).map((s) => [s.team_id, s.rank]))

  async function save(game: Game, team: Team, points: number): Promise<boolean> {
    try {
      await setScore(pin, game.id, team.id, points)
      setError(null)
      void board.reload()
      return true
    } catch (err) {
      const e = toApiError(err)
      if (e.kind === 'bad_pin') lock()
      setError(`${team.name}, ${game.name}: ${e.message}`)
      return false
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display mr-auto text-3xl font-black italic">Team scores</h2>
        <Link to="/scores?mode=screen" className="btn-secondary">
          Open on projector
        </Link>
        <Button variant="secondary" onClick={lock}>
          Lock admin
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl border-2 border-[#B01560] bg-white px-4 py-3 font-semibold text-[#8A0F4B]">
          {error}
        </p>
      )}
      {board.status === 'error' && (
        <p role="alert" className="font-semibold text-[#8A0F4B]">
          {board.error}
        </p>
      )}

      {data && (
        <section aria-labelledby="scores-title" className="card">
          <h3 id="scores-title" className="label text-electric-ink">
            Points per team and game
          </h3>
          <p className="mt-1 text-sm text-navy/80">
            Type the points and press Enter (or leave the box) to save. Each save shows on the leaderboard straight away. Leave a box
            empty until that game has been played.
          </p>
          <ul className="mt-2 list-inside list-disc text-sm text-navy/80">
            {data.games.filter((g) => HINTS[g.id]).map((g) => (
              <li key={g.id}>
                <strong>{g.name}:</strong> {HINTS[g.id]}
              </li>
            ))}
          </ul>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="label border-b-2 border-navy text-[10px]">
                  <th scope="col" className="py-2 pr-3">Team</th>
                  {data.games.map((g) => (
                    <th key={g.id} scope="col" className="py-2 pr-3">
                      {g.name}
                    </th>
                  ))}
                  <th scope="col" className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.teams.map((t) => {
                  const row = ranked.find((r) => r.team.id === t.id)
                  return (
                    <tr key={t.id} className="border-b border-navy/10">
                      <th scope="row" className="py-2 pr-3 font-bold whitespace-nowrap">
                        <span aria-hidden="true" className="mr-2 inline-block h-3 w-3 rounded-full border border-navy align-middle" style={{ background: t.color }} />
                        {t.name}
                      </th>
                      {data.games.map((g) => (
                        <td key={g.id} className="py-2 pr-3">
                          <ScoreCell
                            label={`${g.name} points for ${t.name}`}
                            value={row?.byGame.get(g.id)}
                            hint={g.id === 'beer_pong' && place.has(t.id) ? `${ordinal(place.get(t.id)!)} place` : undefined}
                            onSave={(n) => save(g, t, n)}
                          />
                        </td>
                      ))}
                      <td className="py-2 text-right text-lg font-extrabold tabular-nums">{row?.total ?? 0}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

/** One number box: saves on Enter or blur when changed; ✓ after a save. */
function ScoreCell({ label, value, hint, onSave }: { label: string; value: number | undefined; hint?: string; onSave: (n: number) => Promise<boolean> }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'bad'>('idle')
  const [focused, setFocused] = useState(false)
  const [seen, setSeen] = useState(value)

  // Follow changes from another admin device unless this box is being edited.
  if (value !== seen && !focused) {
    setSeen(value)
    setText(value == null ? '' : String(value))
  }

  async function commit() {
    const t = text.trim()
    if (t === (value == null ? '' : String(value))) return
    if (t === '') {
      setText(value == null ? '' : String(value)) // scores can't be un-set; put the old value back
      return
    }
    const n = Number(t)
    if (!Number.isInteger(n) || n < 0 || n > 999) {
      setState('bad')
      return
    }
    setState('saving')
    setState((await onSave(n)) ? 'saved' : 'bad')
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void commit()
    }
  }

  return (
    <div className="flex items-center gap-1">
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={999}
        aria-label={label}
        aria-invalid={state === 'bad'}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setState('idle')
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          void commit()
        }}
        onKeyDown={onKey}
        className={`w-20 rounded-lg border-2 bg-white px-2 py-1 text-right tabular-nums ${state === 'bad' ? 'border-[#B01560]' : 'border-navy'}`}
      />
      <span aria-live="polite" className="w-4 text-sm font-bold text-[#0B7A76]">
        {state === 'saved' ? '✓' : state === 'saving' ? '…' : ''}
        {state === 'saved' && <span className="sr-only">Saved</span>}
      </span>
      {hint && <span className="text-xs whitespace-nowrap text-navy/70">{hint}</span>}
    </div>
  )
}
