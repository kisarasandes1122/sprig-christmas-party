import { inkOn } from '../../lib/color'
import type { Match, Team } from '../../lib/database.types'
import { winnerOf } from '../../lib/beerPong'

export function TeamChip({ team, size = 'md', dim = false }: { team?: Team; size?: 'sm' | 'md' | 'lg'; dim?: boolean }) {
  if (!team) return <span className="font-bold text-navy/60">TBD</span>
  const sizes = { sm: 'text-xs px-2 py-0.5', md: 'text-sm px-3 py-1', lg: 'text-lg px-4 py-1.5' }
  return (
    <span
      className={`inline-flex max-w-full items-center truncate rounded-full border-2 border-navy font-extrabold ${sizes[size]} ${dim ? 'opacity-60' : ''}`}
      style={{ background: team.color, color: inkOn(team.color) }}
    >
      Team {team.leader}
    </span>
  )
}

export function StatusChip({ match }: { match: Match }) {
  if (match.status === 'live') {
    return (
      <span className="live-chip label inline-flex items-center gap-1.5 rounded-full bg-[#D6247F] px-2.5 py-1 text-[0.625rem] text-white">
        <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
        Live
      </span>
    )
  }
  if (match.status === 'done') return <span className="label rounded-full bg-navy px-2.5 py-1 text-[0.625rem] text-white">Final score</span>
  return <span className="label rounded-full bg-silver px-2.5 py-1 text-[0.625rem] text-navy">Upcoming</span>
}

export function MatchCard({ match, teams }: { match: Match; teams: Map<number, Team> }) {
  const a = match.team_a != null ? teams.get(match.team_a) : undefined
  const b = match.team_b != null ? teams.get(match.team_b) : undefined
  const winner = winnerOf(match)
  const done = match.status === 'done'
  return (
    <article
      className={`rounded-2xl border-2 border-navy bg-white p-3.5 ${match.status === 'live' ? 'live-glow' : 'shadow-[4px_4px_0_0_var(--color-navy)]'}`}
      aria-label={`${a ? `Team ${a.leader}` : 'TBD'} versus ${b ? `Team ${b.leader}` : 'TBD'}, table ${match.table_no ?? '?'}, ${
        done ? `final score ${match.score_a} to ${match.score_b}` : match.status === 'live' ? 'playing now' : 'upcoming'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="label text-[0.625rem] text-navy/80">Table {match.table_no ?? '–'}</span>
        <StatusChip match={match} />
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2" aria-hidden="true">
        <div className="min-w-0 justify-self-start">
          <TeamChip team={a} dim={done && winner !== match.team_a} />
        </div>
        {done ? (
          <span className="font-display text-2xl font-black whitespace-nowrap italic tabular-nums">
            <span className={winner === match.team_a ? '' : 'text-navy/50'}>{match.score_a}</span>
            <span className="mx-1 text-navy/40">–</span>
            <span className={winner === match.team_b ? '' : 'text-navy/50'}>{match.score_b}</span>
          </span>
        ) : (
          <span className="font-display text-lg font-black text-navy/70 italic">vs</span>
        )}
        <div className="min-w-0 justify-self-end">
          <TeamChip team={b} dim={done && winner !== match.team_b} />
        </div>
      </div>
    </article>
  )
}

/** Chrome trophy with a sparkle. Decorative. */
export function Trophy({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 130" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="trophy-chrome" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#C9D1DB" />
          <stop offset="0.5" stopColor="#8E9AAB" />
          <stop offset="0.65" stopColor="#EEF2F7" />
          <stop offset="1" stopColor="#9AA6B6" />
        </linearGradient>
      </defs>
      <g stroke="#0B1F66" strokeWidth="3.5" strokeLinejoin="round" fill="url(#trophy-chrome)">
        <path d="M27 18 C8 18 6 46 34 54" fill="none" />
        <path d="M93 18 C112 18 114 46 86 54" fill="none" />
        <path d="M26 10 H94 V34 C94 58 78 72 60 72 C42 72 26 58 26 34 Z" />
        <rect x="53" y="72" width="14" height="18" />
        <path d="M36 90 H84 L88 106 H32 Z" />
        <rect x="26" y="106" width="68" height="12" rx="3" />
      </g>
      <path d="M44 22 V40" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.9" />
      <path d="M102 2 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z" fill="#1E5BFF" stroke="#0B1F66" strokeWidth="1.5" />
      <path d="M14 60 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z" fill="#fff" stroke="#0B1F66" strokeWidth="1.2" />
    </svg>
  )
}
