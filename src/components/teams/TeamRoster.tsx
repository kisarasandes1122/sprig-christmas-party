import { inkOn } from '../../lib/color'
import type { Attendee, Team } from '../../lib/database.types'

type Props = {
  team: Team
  members: Attendee[]
  /** Attendee ids to highlight (search hit, the person just assigned). */
  highlight?: Set<string>
  headingLevel?: 'h2' | 'h3'
  className?: string
}

/** A team card: colour band with the team name, then the leader (once chosen) and members. */
export function TeamRoster({ team, members, highlight, headingLevel: H = 'h2', className = '' }: Props) {
  const ink = inkOn(team.color)
  const leader = members.find((m) => m.is_leader)
  const others = members.filter((m) => !m.is_leader)
  return (
    <article className={`overflow-hidden rounded-3xl border-2 border-navy bg-white shadow-[5px_5px_0_0_var(--color-navy)] ${className}`}>
      <header className="mirror-grid relative px-5 pt-4 pb-3" style={{ backgroundColor: team.color, color: ink }}>
        <H className="font-display pr-12 text-3xl leading-tight font-black italic">{team.name}</H>
        <span
          className="absolute top-3 right-3 grid h-9 min-w-9 place-items-center rounded-full border-2 border-navy bg-white px-2 text-sm font-extrabold text-navy"
          aria-label={`${members.length} ${members.length === 1 ? 'member' : 'members'}`}
        >
          {members.length}
        </span>
      </header>
      <ul className="divide-y divide-navy/10 px-5 py-2 text-[0.9375rem]">
        {leader ? (
          <li className="flex items-center gap-2 py-1.5 font-bold">
            <span aria-hidden="true">★</span>
            <span className={highlight?.has(leader.id) ? 'rounded bg-electric px-1.5 text-white' : ''}>{leader.name}</span>
            <span className="label ml-auto text-[0.5625rem] text-navy/70">Leader</span>
          </li>
        ) : (
          members.length > 0 && <li className="py-1.5 text-sm text-navy/70 italic">Leader to be chosen</li>
        )}
        {others.map((m) => (
          <li key={m.id} className="py-1.5">
            <span className={highlight?.has(m.id) ? 'rounded bg-electric px-1.5 font-bold text-white' : ''}>{m.name}</span>
            {m.is_walkin && <span className="sr-only"> (walk-in)</span>}
          </li>
        ))}
        {members.length === 0 && <li className="py-1.5 text-sm text-navy/70 italic">Waiting for the first spin…</li>}
      </ul>
    </article>
  )
}
