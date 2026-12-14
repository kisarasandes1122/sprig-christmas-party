import { useState } from 'react'
import { inkOn } from '../../lib/color'
import type { Match, Team } from '../../lib/database.types'
import { MAX_CUPS, scoreProblem } from '../../lib/beerPong'
import { Button } from '../ui/Button'

type Props = {
  match: Match
  teamA?: Team
  teamB?: Team
  busy: boolean
  onSave: (a: number, b: number, overtime: boolean) => void
  onCancel: () => void
}

function Stepper({ team, value, max, onChange }: { team?: Team; value: number; max: number; onChange: (v: number) => void }) {
  const label = team ? `Team ${team.leader}` : 'TBD'
  const btn =
    'grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-2 border-navy bg-white text-3xl font-black shadow-[3px_3px_0_0_var(--color-navy)] active:translate-y-0.5 active:shadow-none disabled:opacity-40'
  return (
    <div className="rounded-2xl border-2 border-navy p-3" style={{ background: team ? `${team.color}22` : undefined }}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate rounded-full border-2 border-navy px-3 py-0.5 text-sm font-extrabold" style={{ background: team?.color, color: team ? inkOn(team.color) : undefined }}>
          {label}
        </span>
        <button
          type="button"
          onClick={() => onChange(MAX_CUPS)}
          className="label rounded-full border-2 border-navy bg-white px-3 py-1 text-[0.625rem]"
        >
          Won (10)
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <button type="button" className={btn} onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0} aria-label={`One cup fewer for ${label}`}>
          −
        </button>
        <output className="font-display text-5xl font-black italic tabular-nums" aria-live="polite" aria-label={`${label} cups`}>
          {value}
        </output>
        <button type="button" className={btn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`One cup more for ${label}`}>
          +
        </button>
      </div>
    </div>
  )
}

export function ScoreEntry({ match, teamA, teamB, busy, onSave, onCancel }: Props) {
  const [a, setA] = useState(match.score_a ?? 0)
  const [b, setB] = useState(match.score_b ?? 0)
  const [overtime, setOvertime] = useState(Math.max(match.score_a ?? 0, match.score_b ?? 0) > MAX_CUPS)
  const max = overtime ? 30 : MAX_CUPS
  const problem = scoreProblem(a, b, overtime)

  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Stepper team={teamA} value={a} max={max} onChange={setA} />
        <Stepper team={teamB} value={b} max={max} onChange={setB} />
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={overtime} onChange={(e) => setOvertime(e.target.checked)} className="h-5 w-5 accent-electric" />
        Overtime (winner went past 10)
      </label>
      {problem && (a > 0 || b > 0) && <p className="text-sm font-semibold text-[#8A0F4B]">{problem}</p>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => onSave(a, b, overtime)} disabled={busy || problem != null} className="flex-1 py-3 text-base sm:flex-none">
          {busy ? 'Saving…' : match.status === 'done' ? 'Save corrected score' : 'Save result'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
