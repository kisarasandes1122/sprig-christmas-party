import { useMemo, useState } from 'react'
import { PageHeader } from '../../components/PageHeader'
import { TeamRoster } from '../../components/teams/TeamRoster'
import { Button } from '../../components/ui/Button'
import { inkOn } from '../../lib/color'
import { useTeamsLive } from '../../hooks/useTeamsLive'
import { matchesName } from '../../lib/search'
import { membersOf } from '../../lib/teamsApi'

export default function PublicTeamsView() {
  const { status, error, teams, attendees, live, reload } = useTeamsLive()
  const [query, setQuery] = useState('')

  const total = attendees.length
  const checkedIn = attendees.filter((a) => a.team_id != null).length
  const hits = useMemo(
    () => (query.trim() ? attendees.filter((a) => matchesName(a.name, query)).slice(0, 6) : []),
    [attendees, query],
  )
  const highlight = useMemo(() => new Set(hits.map((h) => h.id)), [hits])
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams])

  return (
    <>
      <PageHeader eyebrow="Five crews, one dance floor" title="Teams" />
      <div className="mx-auto max-w-6xl px-5 pb-16">
        {status === 'error' && (
          <div role="alert" className="card mx-auto max-w-md text-center">
            <p className="font-bold">Can&apos;t load the teams right now.</p>
            <p className="mt-2 text-sm text-navy/80">{error}</p>
            <Button className="mt-4" onClick={() => void reload()}>
              Try again
            </Button>
          </div>
        )}

        {status !== 'error' && (
          <>
            {/* Search + progress */}
            <div className="mx-auto grid max-w-3xl gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <label htmlFor="find-team" className="label text-electric-ink">
                  Find my team
                </label>
                <input
                  id="find-team"
                  type="search"
                  autoComplete="off"
                  placeholder="Type your name"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="mt-2 w-full rounded-2xl border-2 border-navy bg-white px-4 py-3 text-lg font-semibold shadow-[4px_4px_0_0_var(--color-navy)] placeholder:text-navy/50 focus:outline-none focus-visible:ring-4 focus-visible:ring-electric/40"
                />
              </div>
              <div className="min-w-56" aria-live="polite">
                <p className="text-right font-bold">
                  {status === 'loading' ? 'Loading…' : `${checkedIn} of ${total} checked in`}
                </p>
                <div className="mt-2 h-3 overflow-hidden rounded-full border-2 border-navy bg-white" aria-hidden="true">
                  <div className="h-full bg-electric transition-[width] duration-700" style={{ width: total ? `${(checkedIn / total) * 100}%` : '0%' }} />
                </div>
              </div>
            </div>

            {query.trim() && status === 'ready' && (
              <ul className="mx-auto mt-4 max-w-3xl space-y-2" aria-live="polite" aria-label="Search results">
                {hits.length === 0 && <li className="text-navy/80">No one matches “{query.trim()}”.</li>}
                {hits.map((a) => {
                  const t = a.team_id != null ? teamById.get(a.team_id) : undefined
                  return (
                    <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-navy bg-white px-4 py-2.5">
                      <span className="font-bold">{a.name}</span>
                      {t ? (
                        <span className="ml-auto rounded-full px-3 py-0.5 text-sm font-bold" style={{ background: t.color, color: inkOn(t.color) }}>
                          Team {t.leader} · {t.name}
                        </span>
                      ) : (
                        <span className="ml-auto text-sm text-navy/80">Not checked in yet: spin the wheel at the door!</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Team cards */}
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-busy={status === 'loading'}>
              {status === 'loading'
                ? Array.from({ length: 5 }, (_, i) => (
                    <div key={i} className="h-64 animate-pulse rounded-3xl border-2 border-navy/20 bg-white/60" />
                  ))
                : teams.map((t) => <TeamRoster key={t.id} team={t} members={membersOf(t, attendees)} highlight={highlight} />)}
            </div>

            <div className="mx-auto mt-8 flex max-w-3xl flex-col items-center gap-3 text-center">
              <p className="label inline-flex items-center gap-2 text-[0.625rem] text-navy/80">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${live ? 'bg-[#0E9F9A] motion-safe:animate-pulse' : 'bg-silver'}`} aria-hidden="true" />
                {live ? 'Live: updates as people spin' : 'Refreshing every 20 seconds'}
              </p>
              <div className="rounded-2xl border-2 border-dashed border-navy/40 px-5 py-3 text-sm text-navy/80">
                <strong className="text-navy">Teams are balanced automatically.</strong> Each spin can only land on a team
                with the fewest people, so team sizes never differ by more than one, however many people turn up.
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}
