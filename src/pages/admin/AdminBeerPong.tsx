import { useMemo, useState } from 'react'
import { StatusChip, TeamChip } from '../../components/beerpong/parts'
import { ScoreEntry } from '../../components/beerpong/ScoreEntry'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import {
  fetchBeerPong,
  finalMatch,
  generateFinal,
  generateSchedule,
  groupComplete,
  groupRounds,
  recordResult,
  setMatchStatus,
} from '../../lib/beerPong'
import type { Match, Team } from '../../lib/database.types'
import { toApiError } from '../../lib/teamsApi'

type Props = { pin: string; lock: () => void }

export function AdminBeerPong({ pin, lock }: Props) {
  const { data, reload } = useLiveQuery(fetchBeerPong, ['matches'])
  const teams = useMemo(() => new Map((data?.teams ?? []).map((t) => [t.id, t])), [data?.teams])
  const matches = useMemo(() => data?.matches ?? [], [data?.matches])
  const rounds = useMemo(() => groupRounds(data?.teams ?? [], matches), [data?.teams, matches])
  const final = finalMatch(matches)
  const groupDone = groupComplete(matches)

  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'schedule' | 'final' | null>(null)
  /** Set when generate_final says the top two can't be decided automatically. */
  const [tiedTop, setTiedTop] = useState<number[] | null>(null)
  const [picks, setPicks] = useState<[string, string]>(['', ''])

  async function run(key: string, action: () => Promise<unknown>, ok: string) {
    setBusy(key)
    setNotice(null)
    try {
      await action()
      setNotice({ tone: 'ok', text: ok })
      await reload()
      return true
    } catch (err) {
      const e = toApiError(err)
      if (e.kind === 'bad_pin') lock()
      if (e.hint === 'needs_decision' && e.details) setTiedTop(e.details.split(',').map(Number))
      setNotice({ tone: 'error', text: e.message })
      return false
    } finally {
      setBusy(null)
    }
  }

  const name = (id: number | null) => (id != null ? `Team ${teams.get(id)?.leader}` : 'TBD')

  async function saveScore(m: Match, a: number, b: number, overtime: boolean) {
    const ok = await run(m.id, () => recordResult(pin, m.id, a, b, overtime), `Saved: ${name(m.team_a)} ${a} – ${b} ${name(m.team_b)}.`)
    if (ok) setEditing(null)
  }

  function changeStatus(m: Match, status: 'live' | 'scheduled') {
    void run(m.id, () => setMatchStatus(pin, m.id, status), status === 'live' ? `${name(m.team_a)} vs ${name(m.team_b)} is LIVE.` : 'Moved back to upcoming.')
  }

  async function makeFinal(force: boolean) {
    const [a, b] = picks.map(Number)
    const chosen = tiedTop && a && b ? { teamA: a, teamB: b } : {}
    const ok = await run('final', () => generateFinal(pin, { force, ...chosen }), 'The Final is set!')
    if (ok) {
      setTiedTop(null)
      setPicks(['', ''])
    }
    setConfirm(null)
  }

  if (!data) return <p className="label text-navy/70">Loading tournament…</p>

  const tiedTeams = (tiedTop ?? []).map((id) => teams.get(id)).filter(Boolean) as Team[]

  return (
    <div className="space-y-6">
      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border-2 bg-white px-4 py-3 font-semibold ${notice.tone === 'error' ? 'border-[#B01560] text-[#8A0F4B]' : 'border-[#0E9F9A] text-navy'}`}
        >
          {notice.text}
        </p>
      )}

      <section className="card space-y-3" aria-labelledby="bp-setup">
        <h3 id="bp-setup" className="label text-electric-ink">
          Tournament setup
        </h3>
        {matches.length === 0 ? (
          <>
            <p className="text-sm text-navy/80">Creates 10 group games (5 rounds, 2 tables, one bye per round) using the circle method.</p>
            <Button disabled={busy != null} onClick={() => void run('schedule', () => generateSchedule(pin), 'Schedule ready: 10 games over 5 rounds.')}>
              Generate schedule
            </Button>
          </>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={busy != null || !groupDone || final != null}
              onClick={() => void makeFinal(false)}
              title={groupDone ? undefined : 'Finish all 10 group games first'}
            >
              Generate Final
            </Button>
            {final && (
              <Button variant="secondary" disabled={busy != null} onClick={() => setConfirm('final')}>
                Recreate Final…
              </Button>
            )}
            <Button variant="secondary" disabled={busy != null} onClick={() => setConfirm('schedule')}>
              Regenerate schedule…
            </Button>
          </div>
        )}
        {matches.length > 0 && !groupDone && (
          <p className="text-sm text-navy/75">
            {matches.filter((m) => m.stage === 'group' && m.status === 'done').length} of {matches.filter((m) => m.stage === 'group').length} group games
            done. The Final unlocks when all are finished.
          </p>
        )}

        {tiedTeams.length > 0 && (
          <div className="rounded-2xl border-2 border-[#D99A00] bg-[#D99A00]/10 p-3">
            <p className="text-sm font-bold">Tie at the top. Pick the two finalists:</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {[0, 1].map((i) => (
                <label key={i} className="text-sm">
                  <span className="sr-only">Finalist {i + 1}</span>
                  <select
                    value={picks[i]}
                    onChange={(e) => setPicks((p) => (i === 0 ? [e.target.value, p[1]] : [p[0], e.target.value]))}
                    className="rounded-lg border-2 border-navy bg-white px-2 py-1"
                  >
                    <option value="">{i === 0 ? 'Finalist (table side A)' : 'Finalist (side B)'}</option>
                    {tiedTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        Team {t.leader}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <Button className="px-4 py-2 text-xs" disabled={!picks[0] || !picks[1] || picks[0] === picks[1] || busy != null} onClick={() => void makeFinal(final != null)}>
                Set Final
              </Button>
            </div>
          </div>
        )}
      </section>

      {final && (
        <section aria-labelledby="bp-final">
          <h3 id="bp-final" className="label text-electric-ink">
            Final
          </h3>
          <ul className="mt-2">
            <MatchRow m={final} label="🏆 Final" editing={editing === final.id} teams={teams} busy={busy} onEdit={setEditing} onStatus={changeStatus} onSave={(m, a, b, ot) => void saveScore(m, a, b, ot)} />
          </ul>
        </section>
      )}

      {rounds.map((r) => (
        <section key={r.round} aria-labelledby={`bp-round-${r.round}`}>
          <div className="flex items-baseline justify-between">
            <h3 id={`bp-round-${r.round}`} className="label text-electric-ink">
              Round {r.round}
            </h3>
            {r.bye != null && <span className="text-xs text-navy/75">Bye: {name(r.bye)}</span>}
          </div>
          <ul className="mt-2 grid gap-3 md:grid-cols-2">
            {r.matches.map((m) => (
              <MatchRow key={m.id} m={m} editing={editing === m.id} teams={teams} busy={busy} onEdit={setEditing} onStatus={changeStatus} onSave={(m, a, b, ot) => void saveScore(m, a, b, ot)} />
            ))}
          </ul>
        </section>
      ))}

      <ConfirmDialog
        open={confirm === 'schedule'}
        title="Regenerate the schedule?"
        confirmLabel="Delete results and regenerate"
        busy={busy === 'schedule'}
        onConfirm={() => void run('schedule', () => generateSchedule(pin, true), 'New schedule created.').then(() => setConfirm(null))}
        onCancel={() => setConfirm(null)}
      >
        This deletes every match, every score and the Final, then creates a fresh round-robin. It can&apos;t be undone.
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'final'}
        title="Recreate the Final?"
        confirmLabel="Recreate Final"
        busy={busy === 'final'}
        onConfirm={() => void makeFinal(true)}
        onCancel={() => setConfirm(null)}
      >
        The current Final (and its score, if any) is deleted and rebuilt from the latest standings. Use this after correcting a
        group score.
      </ConfirmDialog>
    </div>
  )
}

type RowProps = {
  m: Match
  label?: string
  teams: Map<number, Team>
  editing: boolean
  busy: string | null
  onEdit: (id: string | null) => void
  onStatus: (m: Match, status: 'live' | 'scheduled') => void
  onSave: (m: Match, a: number, b: number, overtime: boolean) => void
}

/** Top-level (not nested) so live refreshes don't remount it and wipe a score being typed. */
function MatchRow({ m, label, teams, editing, busy, onEdit, onStatus, onSave }: RowProps) {
  const a = teams.get(m.team_a ?? -1)
  const b = teams.get(m.team_b ?? -1)
  return (
    <li className="rounded-2xl border-2 border-navy bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        {label && <span className="label text-[10px] text-electric-ink">{label}</span>}
        <span className="label text-[10px] text-navy/70">Table {m.table_no}</span>
        <StatusChip match={m} />
        {m.status === 'done' && (
          <span className="font-display ml-1 text-lg font-black italic tabular-nums">
            {m.score_a}–{m.score_b}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <TeamChip team={a as Team | undefined} size="sm" />
        <span className="text-xs font-bold">vs</span>
        <TeamChip team={b as Team | undefined} size="sm" />
      </div>
      {editing ? (
        <ScoreEntry
          match={m}
          teamA={a}
          teamB={b}
          busy={busy === m.id}
          onSave={(sa, sb, ot) => onSave(m, sa, sb, ot)}
          onCancel={() => onEdit(null)}
        />
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {m.status === 'scheduled' && (
            <Button className="px-4 py-2 text-xs" disabled={busy != null} onClick={() => onStatus(m, 'live')}>
              Mark live
            </Button>
          )}
          {m.status === 'live' && (
            <Button variant="secondary" className="px-4 py-2 text-xs" disabled={busy != null} onClick={() => onStatus(m, 'scheduled')}>
              Back to upcoming
            </Button>
          )}
          <Button variant={m.status === 'done' ? 'secondary' : 'primary'} className="px-4 py-2 text-xs" disabled={busy != null} onClick={() => onEdit(m.id)}>
            {m.status === 'done' ? 'Edit score' : 'Enter score'}
          </Button>
        </div>
      )}
    </li>
  )
}
