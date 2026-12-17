import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/Button'
import { useBigScreen } from '../hooks/useBigScreen'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { inkOn } from '../lib/color'
import { rankTeams } from '../lib/scoreboard'
import { fetchScoreboard } from '../lib/scoresApi'

export default function ScoresPage() {
  const [params] = useSearchParams()
  const screen = params.get('mode') === 'screen'
  useBigScreen(screen)
  const { status, data, error, live, reload } = useLiveQuery(fetchScoreboard, ['team_scores', 'teams'])
  const ranked = useMemo(() => (data ? rankTeams(data) : []), [data])
  const top = ranked[0]?.total ? ranked[0].total : 0
  const anyScores = (data?.scores.length ?? 0) > 0

  return (
    <>
      {/* On the projector every row must fit one screen: no big page header there. */}
      {!screen && <PageHeader eyebrow="Team scores" title="Leaderboard" />}
      <div className={`mx-auto max-w-5xl space-y-8 px-5 pb-16 ${screen ? 'pt-4' : ''}`}>
        {status === 'error' && (
          <div role="alert" className="card mx-auto max-w-md text-center">
            <p className="font-bold">Can&apos;t load the scores right now.</p>
            <p className="mt-2 text-sm text-navy/80">{error}</p>
            <Button className="mt-4" onClick={() => void reload()}>
              Try again
            </Button>
          </div>
        )}
        {status === 'loading' && <div className="h-60 animate-pulse rounded-3xl border-2 border-navy/20 bg-white/60" aria-busy="true" />}

        {data && (
          <>
            <section aria-labelledby="board-title">
              <div className="flex items-center gap-3">
                <h2 id="board-title" className="font-display mr-auto text-3xl font-black italic">
                  {screen ? 'Leaderboard' : 'Overall'}
                </h2>
                <span className={`label text-[0.625rem] ${live ? 'text-[#0B7A76]' : 'text-navy/60'}`}>{live ? '● Live' : 'Updating every 20 s'}</span>
              </div>
              {!anyScores && <p className="mt-2 text-navy/80">No points yet. Scores appear here as soon as each game is marked.</p>}
              <ol className="mt-4 space-y-3" aria-label="Teams by total points">
                {ranked.map((r) => {
                  const leading = anyScores && r.rank === 1
                  return (
                    <li
                      key={r.team.id}
                      className={`relative overflow-hidden rounded-3xl border-2 border-navy bg-white shadow-[4px_4px_0_0_var(--color-navy)] ${leading ? 'ring-4 ring-electric/40' : ''}`}
                    >
                      {/* Bar showing the share of the leader's total. */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 opacity-25 transition-[width] duration-700 motion-reduce:transition-none"
                        style={{ width: top ? `${(r.total / top) * 100}%` : '0%', background: r.team.color }}
                      />
                      <div className="relative flex items-center gap-4 px-4 py-3">
                        <span className="font-display w-10 text-center text-3xl font-black italic tabular-nums" aria-label={`Rank ${r.rank}`}>
                          {r.rank}
                        </span>
                        <span
                          className="rounded-full border-2 border-navy px-3 py-1 font-display text-xl font-black italic sm:text-2xl"
                          style={{ background: r.team.color, color: inkOn(r.team.color) }}
                        >
                          {r.team.name}
                        </span>
                        {leading && <span aria-label="in the lead">👑</span>}
                        <span className="font-display ml-auto text-4xl font-black italic tabular-nums">
                          {r.total}
                          <span className="sr-only"> points</span>
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>

            <section aria-labelledby="breakdown-title" className="card">
              <h2 id="breakdown-title" className="label text-electric-ink">
                Points per game
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm sm:text-base">
                  <thead>
                    <tr className="label border-b-2 border-navy text-[0.625rem]">
                      <th scope="col" className="py-2 pr-3">Team</th>
                      {data.games.map((g) => (
                        <th key={g.id} scope="col" className="py-2 pr-3 text-right">
                          {g.name}
                        </th>
                      ))}
                      <th scope="col" className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((r) => (
                      <tr key={r.team.id} className="border-b border-navy/10">
                        <th scope="row" className="py-2 pr-3 font-bold">
                          <span aria-hidden="true" className="mr-2 inline-block h-3 w-3 rounded-full border border-navy align-middle" style={{ background: r.team.color }} />
                          {r.team.name}
                        </th>
                        {data.games.map((g) => (
                          <td key={g.id} className="py-2 pr-3 text-right tabular-nums">
                            {r.byGame.get(g.id) ?? '–'}
                          </td>
                        ))}
                        <td className="py-2 text-right font-extrabold tabular-nums">{r.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {!screen && (
              <Link
                to="/beer-pong"
                className="card flex items-center gap-4 transition-colors hover:bg-electric/5"
              >
                <span aria-hidden="true" className="text-4xl">🏓</span>
                <span>
                  <span className="font-display block text-2xl font-black italic">Beer Pong</span>
                  <span className="text-navy/80">Schedule, live results and standings →</span>
                </span>
              </Link>
            )}
          </>
        )}
      </div>
    </>
  )
}
