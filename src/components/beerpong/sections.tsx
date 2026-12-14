import { useEffect, useRef } from 'react'
import type { Attendee, Match, Standing, Team } from '../../lib/database.types'
import { inkOn } from '../../lib/color'
import { membersOf } from '../../lib/teamsApi'
import { nowAndNext, winnerOf } from '../../lib/beerPong'
import { Confetti } from '../teams/Confetti'
import { Button } from '../ui/Button'
import { ChromeText } from '../ui/ChromeText'
import { TeamChip, Trophy } from './parts'

type TeamMap = Map<number, Team>

/* Now playing / up next ---------------------------------------------------- */

export function NowNextBanner({ matches, teams }: { matches: Match[]; teams: TeamMap }) {
  const { now, next } = nowAndNext(matches)
  const line = (m: Match) => (
    <span key={m.id} className="inline-flex flex-wrap items-center gap-1.5">
      <span className="label text-[0.625rem] text-white/80">T{m.table_no}</span>
      <TeamChip team={teams.get(m.team_a ?? -1)} size="sm" />
      <span className="text-xs font-bold text-white/80">vs</span>
      <TeamChip team={teams.get(m.team_b ?? -1)} size="sm" />
      {m.stage === 'final' && <span className="label text-[0.625rem] text-white">· Final</span>}
    </span>
  )
  return (
    <section aria-label="Now playing and up next" aria-live="polite" className="mirror-grid rounded-3xl border-2 border-navy bg-navy px-5 py-4 text-white shadow-[5px_5px_0_0_var(--color-electric)]">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <p className="label text-[0.6875rem] text-[#FF8CC6]">● Now playing</p>
          <div className="mt-2 flex flex-col gap-2">{now.length ? now.map(line) : <span className="text-white/80">Both tables are free right now.</span>}</div>
        </div>
        <div>
          <p className="label text-[0.6875rem] text-silver">Up next</p>
          <div className="mt-2 flex flex-col gap-2">{next.length ? next.map(line) : <span className="text-white/80">Nothing waiting right now.</span>}</div>
        </div>
      </div>
    </section>
  )
}

/* Standings ---------------------------------------------------------------- */

export function StandingsTable({ standings, teams, groupDone }: { standings: Standing[]; teams: TeamMap; groupDone: boolean }) {
  const anyPlayed = standings.some((s) => s.played > 0)
  const ranks = standings.map((s) => s.rank)
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <caption className="sr-only">Group standings, ranked by wins, then cup difference, head-to-head, cups for</caption>
        <thead>
          <tr className="label border-b-2 border-navy text-[0.625rem]">
            <th scope="col" className="py-2 pr-2">#</th>
            <th scope="col" className="py-2 pr-2">Team</th>
            <th scope="col" className="py-2 px-1 text-center" title="Played"><abbr title="Played">P</abbr></th>
            <th scope="col" className="py-2 px-1 text-center"><abbr title="Wins">W</abbr></th>
            <th scope="col" className="py-2 px-1 text-center"><abbr title="Losses">L</abbr></th>
            <th scope="col" className="hidden py-2 px-1 text-center sm:table-cell"><abbr title="Cups for">CF</abbr></th>
            <th scope="col" className="hidden py-2 px-1 text-center sm:table-cell"><abbr title="Cups against">CA</abbr></th>
            <th scope="col" className="py-2 pl-1 text-right"><abbr title="Cup difference">+/−</abbr></th>
          </tr>
        </thead>
        <tbody>
          {standings.map((s) => {
            const t = teams.get(s.team_id)
            const leader = anyPlayed && s.rank === 1 && !s.tied
            const shared = ranks.filter((r) => r === s.rank).length > 1
            return (
              <tr key={s.team_id} className={`border-b border-navy/10 ${leader ? 'shimmer-row bg-electric/10 font-bold' : ''}`}>
                <td className="py-2.5 pr-2 font-extrabold">
                  {anyPlayed ? `${shared ? '=' : ''}${s.rank}` : '–'}
                </td>
                <td className="py-2.5 pr-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="h-4 w-4 shrink-0 rounded-full border-2 border-navy" style={{ background: t?.color }} aria-hidden="true" />
                    <span className="font-bold">Team {t?.leader}</span>
                    {leader && <span aria-label="leader">👑</span>}
                    {groupDone && s.tied && s.rank <= 2 && (
                      <span className="label rounded-full bg-[#D99A00] px-2 py-0.5 text-[0.5625rem] text-navy">Tie: admin decides</span>
                    )}
                  </span>
                </td>
                <td className="px-1 text-center">{s.played}</td>
                <td className="px-1 text-center font-bold">{s.wins}</td>
                <td className="px-1 text-center">{s.losses}</td>
                <td className="hidden px-1 text-center sm:table-cell">{s.cups_for}</td>
                <td className="hidden px-1 text-center sm:table-cell">{s.cups_against}</td>
                <td className="pl-1 text-right font-bold">{s.cup_diff > 0 ? `+${s.cup_diff}` : s.cup_diff}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* Final (bracket card) ----------------------------------------------------- */

export function FinalCard({ final, standings, teams }: { final: Match | null; standings: Standing[]; teams: TeamMap }) {
  const champion = final ? winnerOf(final) : null
  const seed = (i: 0 | 1) => {
    if (final) return teams.get((i === 0 ? final.team_a : final.team_b) ?? -1)
    return undefined
  }
  const leaderNow = standings[0]?.played ? teams.get(standings[0].team_id) : undefined
  return (
    <section aria-labelledby="final-title" className="card relative overflow-clip">
      <div className="blue-glow absolute -top-16 -right-16 h-48 w-48" aria-hidden="true" />
      <div className="relative flex items-start gap-4">
        <Trophy className="w-16 shrink-0 sm:w-20" />
        <div className="min-w-0 flex-1">
          <h2 id="final-title" className="label text-electric">
            The Final
          </h2>
          <p className="font-display text-2xl leading-tight font-black italic">
            {champion ? `Team ${teams.get(champion)?.leader} are champions!` : final ? '1st vs 2nd, winner takes all' : 'Top two teams after the group stage'}
          </p>
        </div>
      </div>
      <div className="relative mt-4 grid grid-cols-[1fr_auto] items-stretch gap-x-3">
        {/* Bracket: two seeds joined to the trophy line */}
        <div className="flex flex-col gap-2">
          {([0, 1] as const).map((i) => {
            const t = seed(i)
            const score = final ? (i === 0 ? final.score_a : final.score_b) : null
            const won = champion != null && t?.id === champion
            return (
              <div key={i} className={`flex items-center justify-between gap-2 rounded-xl border-2 border-navy px-3 py-2 ${won ? 'bg-electric/10' : 'bg-cream'}`}>
                <span className="label text-[0.5625rem] text-navy/70">{i === 0 ? '1st' : '2nd'}</span>
                <span className="min-w-0 flex-1">{t ? <TeamChip team={t} size="sm" /> : <span className="text-sm font-bold text-navy/60">TBD</span>}</span>
                {final?.status === 'done' && <span className="font-display text-xl font-black italic tabular-nums">{score}</span>}
              </div>
            )
          })}
        </div>
        <div className="flex w-6 flex-col items-stretch" aria-hidden="true">
          <div className="h-1/4 border-b-0" />
          <div className="flex-1 rounded-r-lg border-2 border-l-0 border-navy" />
          <div className="h-1/4" />
        </div>
      </div>
      <p className="relative mt-3 text-sm text-navy/80">
        {final
          ? final.status === 'live'
            ? 'Playing now on table 1!'
            : final.status === 'done'
              ? 'What a game. 🏆'
              : 'Table 1, coming up after the group stage.'
          : leaderNow
            ? `If it ended now: Team ${leaderNow.leader} would be top seed.`
            : 'The Final appears once all 10 group games are done.'}
      </p>
    </section>
  )
}

/* Champions celebration -------------------------------------------------- */

export function ChampionsOverlay({ team, attendees, onClose }: { team: Team; attendees: Attendee[]; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const members = membersOf(team, attendees)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="champions-title"
      onClick={onClose}
      className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-navy p-5 text-center text-white"
    >
      <div className="mirror-grid absolute inset-0 opacity-40" aria-hidden="true" />
      <div className="blue-glow absolute inset-0" aria-hidden="true" />
      <Confetti colors={[team.color, '#ffffff', '#1E5BFF']} count={90} />
      <div className="relative w-full max-w-xl" onClick={(e) => e.stopPropagation()}>
        <Trophy className="mx-auto w-28 motion-safe:animate-float sm:w-36" />
        <p className="label mt-3 text-silver">Beer Pong 2026</p>
        <h2 id="champions-title" className="mt-1">
          <ChromeText as="span" className="text-[clamp(3rem,13vw,6.5rem)] leading-none">
            CHAMPIONS 🏆
          </ChromeText>
        </h2>
        <p className="mt-4 inline-block rounded-full border-2 border-white px-5 py-2 font-display text-3xl font-black italic" style={{ background: team.color, color: inkOn(team.color) }}>
          Team {team.leader}
        </p>
        <p className="label mt-2 text-xs text-silver">{team.name}</p>
        <ul className="mt-5 flex flex-wrap justify-center gap-2" aria-label="Winning team">
          {members.map((m) => (
            <li key={m.id} className="rounded-full bg-white px-3 py-1 text-sm font-bold text-navy">
              {m.is_leader ? '★ ' : ''}
              {m.name}
            </li>
          ))}
        </ul>
        <Button ref={close} variant="secondary" className="mt-7" onClick={onClose}>
          Back to the scores
        </Button>
      </div>
    </div>
  )
}

