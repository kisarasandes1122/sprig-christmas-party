import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { MatchCard } from '../components/beerpong/parts'
import { ChampionsOverlay, FinalCard, NowNextBanner, StandingsTable } from '../components/beerpong/sections'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/Button'
import { useBigScreen } from '../hooks/useBigScreen'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { fetchBeerPong, finalMatch, groupComplete, groupRounds, winnerOf } from '../lib/beerPong'

const SEEN_KEY = 'sprig-champions-seen'

export default function BeerPongPage() {
  // Projector view only (/beer-pong?mode=screen): normal size everywhere else.
  const [params] = useSearchParams()
  useBigScreen(params.get('mode') === 'screen')
  const { status, data, error, live, reload } = useLiveQuery(fetchBeerPong, ['matches', 'teams'])
  const teams = useMemo(() => new Map((data?.teams ?? []).map((t) => [t.id, t])), [data?.teams])
  const matches = useMemo(() => data?.matches ?? [], [data?.matches])
  const rounds = useMemo(() => groupRounds(data?.teams ?? [], matches), [data?.teams, matches])
  const final = finalMatch(matches)
  const champion = final ? winnerOf(final) : null
  const groupDone = groupComplete(matches)

  // Celebrate once per result on this device (projector included).
  const celebrationKey = final && champion ? `${final.id}:${final.score_a}-${final.score_b}` : null
  const [seenKey, setSeenKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SEEN_KEY)
    } catch {
      return null
    }
  })
  const showChampions = celebrationKey != null && celebrationKey !== seenKey
  const closeChampions = useCallback(() => {
    setSeenKey(celebrationKey)
    try {
      if (celebrationKey) localStorage.setItem(SEEN_KEY, celebrationKey)
    } catch {
      /* ignore */
    }
  }, [celebrationKey])

  return (
    <>
      <PageHeader eyebrow="The tournament" title="Beer Pong" />
      <div className="mx-auto max-w-6xl px-5 pb-16">
        {status === 'error' && (
          <div role="alert" className="card mx-auto max-w-md text-center">
            <p className="font-bold">Can&apos;t load the tournament right now.</p>
            <p className="mt-2 text-sm text-navy/80">{error}</p>
            <Button className="mt-4" onClick={() => void reload()}>
              Try again
            </Button>
          </div>
        )}

        {status === 'loading' && <div className="h-40 animate-pulse rounded-3xl border-2 border-navy/20 bg-white/60" aria-busy="true" />}

        {data && (
          <div className="space-y-8">
            <NowNextBanner matches={matches} teams={teams} />

            <p className="mx-auto max-w-2xl rounded-2xl border-2 border-dashed border-navy/40 px-5 py-3 text-center text-sm">
              🥤 <strong>Water or soda cups are totally fine, everyone can play!</strong> Round robin: every team plays every
              other team once on 2 tables, then the top 2 meet in the Final. First to sink all 10 cups wins.
            </p>

            <div className="grid gap-8 lg:grid-cols-[1fr_25rem]">
              {/* Schedule */}
              <section aria-labelledby="schedule-title">
                <h2 id="schedule-title" className="font-display text-3xl font-black italic">
                  Schedule
                </h2>
                {rounds.length === 0 && <p className="mt-3 text-navy/80">The fixtures will appear here once the organisers kick things off.</p>}
                <div className="mt-4 space-y-6">
                  {rounds.map((r) => (
                    <section key={r.round} aria-labelledby={`round-${r.round}`}>
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 id={`round-${r.round}`} className="label text-electric-ink">
                          Round {r.round}
                        </h3>
                        {r.bye != null && <p className="text-xs text-navy/80">Bye: {teams.get(r.bye)?.name}</p>}
                      </div>
                      <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        {r.matches.map((m) => (
                          <MatchCard key={m.id} match={m} teams={teams} />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </section>

              {/* Standings + Final */}
              <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
                <FinalCard final={final} standings={data.standings} teams={teams} />
                <section aria-labelledby="standings-title" className="card">
                  <div className="flex items-baseline justify-between">
                    <h2 id="standings-title" className="label text-electric">
                      Standings
                    </h2>
                    <span className="label text-[0.5625rem] text-navy/70">{live ? '● Live' : 'Refreshing'}</span>
                  </div>
                  <div className="mt-2">
                    <StandingsTable standings={data.standings} teams={teams} groupDone={groupDone} />
                  </div>
                  <p className="mt-3 text-xs text-navy/75">Ranked by wins, then cup difference, head-to-head, then cups for.</p>
                </section>
              </div>
            </div>
          </div>
        )}
      </div>

      {showChampions && champion != null && teams.get(champion) && (
        <ChampionsOverlay team={teams.get(champion)!} attendees={data?.attendees ?? []} onClose={closeChampions} />
      )}
    </>
  )
}
