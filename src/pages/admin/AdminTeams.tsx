import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useTeamsLive } from '../../hooks/useTeamsLive'
import { inkOn } from '../../lib/color'
import type { Attendee } from '../../lib/database.types'
import { byName, matchesName } from '../../lib/search'
import {
  addAttendees,
  countByTeam,
  reassign,
  removeAttendee,
  resetTeams,
  toApiError,
  unassign,
} from '../../lib/teamsApi'

type Props = { pin: string; lock: () => void }

export function AdminTeams({ pin, lock }: Props) {
  const data = useTeamsLive()
  const { teams, attendees } = data
  const [filter, setFilter] = useState('')
  const [names, setNames] = useState('')
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [rowBusy, setRowBusy] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [toRemove, setToRemove] = useState<Attendee | null>(null)
  const [busy, setBusy] = useState(false)

  const counts = useMemo(() => countByTeam(teams, attendees), [teams, attendees])
  const sizes = [...counts.values()]
  const spread = sizes.length ? Math.max(...sizes) - Math.min(...sizes) : 0
  const assignedGuests = attendees.filter((a) => !a.is_leader && a.team_id != null).length
  const rows = useMemo(() => attendees.filter((a) => matchesName(a.name, filter)).sort(byName), [attendees, filter])

  /** Run a PIN-protected action with consistent error handling. */
  async function run<T>(action: () => Promise<T>, ok: (r: T) => string): Promise<boolean> {
    setNotice(null)
    try {
      const r = await action()
      setNotice({ tone: 'ok', text: ok(r) })
      return true
    } catch (err) {
      const e = toApiError(err)
      if (e.kind === 'bad_pin') lock()
      setNotice({ tone: 'error', text: e.message })
      return false
    }
  }

  async function addNames(e: FormEvent) {
    e.preventDefault()
    const list = names.split(/\r?\n|,/).map((n) => n.trim()).filter(Boolean)
    if (!list.length) return
    setBusy(true)
    const ok = await run(
      () => addAttendees(pin, list),
      (added) => `Added ${added} ${added === 1 ? 'name' : 'names'}${added < list.length ? ` (${list.length - added} already on the list)` : ''}.`,
    )
    if (ok) {
      setNames('')
      await data.reload()
    }
    setBusy(false)
  }

  async function changeTeam(a: Attendee, value: string) {
    setRowBusy(a.id)
    const teamId = value ? Number(value) : null
    const team = teams.find((t) => t.id === teamId)
    await run(
      async () => {
        const row = teamId ? await reassign(pin, a.id, teamId) : await unassign(pin, a.id)
        data.upsertLocal(row)
        return row
      },
      () => (team ? `${a.name} moved to Team ${team.leader}.` : `${a.name} no longer has a team.`),
    )
    setRowBusy(null)
  }

  async function doRemove() {
    if (!toRemove) return
    setBusy(true)
    const target = toRemove
    const ok = await run(
      async () => {
        await removeAttendee(pin, target.id)
        data.removeLocal(target.id)
      },
      () => `${target.name} removed from the list.`,
    )
    setBusy(false)
    if (ok) setToRemove(null)
  }

  async function doReset() {
    setBusy(true)
    const ok = await run(
      () => resetTeams(pin),
      (n) => `Reset done: ${n} ${n === 1 ? 'person' : 'people'} cleared. Leaders kept their teams.`,
    )
    if (ok) await data.reload()
    setBusy(false)
    setConfirmReset(false)
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display mr-auto text-3xl font-black italic">Teams</h2>
        <Link to="/teams?mode=kiosk" className="btn-primary">
          Open kiosk
        </Link>
        <Button variant="secondary" onClick={lock}>
          Lock admin
        </Button>
      </div>

      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border-2 px-4 py-3 font-semibold ${notice.tone === 'error' ? 'border-[#B01560] bg-white text-[#8A0F4B]' : 'border-[#0E9F9A] bg-white text-navy'}`}
        >
          {notice.text}
        </p>
      )}

      {data.status === 'error' && (
        <p role="alert" className="font-semibold text-[#8A0F4B]">
          {data.error}
        </p>
      )}

      {/* Summary */}
      <section aria-labelledby="summary-title" className="card">
        <h3 id="summary-title" className="label text-electric-ink">
          Team sizes
        </h3>
        <ul className="mt-3 flex flex-wrap gap-2">
          {teams.map((t) => (
            <li key={t.id} className="rounded-full border-2 border-navy px-3 py-1 text-sm font-bold" style={{ background: t.color, color: inkOn(t.color) }}>
              {t.leader}: {counts.get(t.id) ?? 0}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">
          {spread <= 1 ? (
            <span>Balanced: sizes differ by at most one.</span>
          ) : (
            <span className="font-semibold text-[#8A0F4B]">
              Out of balance by {spread} after manual changes. New spins will even it out, or move someone by hand.
            </span>
          )}{' '}
          {assignedGuests} guests assigned, {attendees.filter((a) => a.team_id == null).length} waiting.
        </p>
      </section>

      {/* Add names */}
      <section aria-labelledby="add-title" className="card">
        <h3 id="add-title" className="label text-electric-ink">
          Add names to the roster
        </h3>
        <form onSubmit={addNames} className="mt-3">
          <label htmlFor="add-names" className="text-sm text-navy/80">
            One name per line (or comma separated). Duplicates are skipped.
          </label>
          <textarea
            id="add-names"
            rows={4}
            value={names}
            onChange={(e) => setNames(e.target.value)}
            className="mt-2 w-full rounded-2xl border-2 border-navy bg-cream px-4 py-3 focus:outline-none focus-visible:ring-4 focus-visible:ring-electric/40"
          />
          <Button type="submit" className="mt-3" disabled={busy || !names.trim()}>
            Add names
          </Button>
        </form>
      </section>

      {/* Roster */}
      <section aria-labelledby="roster-title" className="card">
        <div className="flex flex-wrap items-end gap-3">
          <h3 id="roster-title" className="label mr-auto text-electric-ink">
            Roster ({attendees.length})
          </h3>
          <label htmlFor="roster-filter" className="sr-only">
            Filter names
          </label>
          <input
            id="roster-filter"
            type="search"
            placeholder="Filter names"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full rounded-xl border-2 border-navy bg-cream px-3 py-2 sm:w-64"
          />
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="label border-b-2 border-navy text-[10px]">
                <th scope="col" className="py-2 pr-3">Name</th>
                <th scope="col" className="py-2 pr-3">Team</th>
                <th scope="col" className="hidden py-2 pr-3 sm:table-cell">Checked in</th>
                <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-b border-navy/10">
                  <td className="py-2 pr-3 font-semibold">
                    {a.name}
                    {a.is_leader && <span className="label ml-2 text-[9px] text-electric-ink">Leader</span>}
                    {a.is_walkin && <span className="label ml-2 text-[9px] text-navy/70">Walk-in</span>}
                  </td>
                  <td className="py-2 pr-3">
                    <label className="sr-only" htmlFor={`team-${a.id}`}>
                      Team for {a.name}
                    </label>
                    <select
                      id={`team-${a.id}`}
                      value={a.team_id ?? ''}
                      disabled={a.is_leader || rowBusy === a.id}
                      onChange={(e) => void changeTeam(a, e.target.value)}
                      className="rounded-lg border-2 border-navy bg-white px-2 py-1 disabled:opacity-60"
                    >
                      <option value="">No team</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          Team {t.leader}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="hidden py-2 pr-3 text-navy/80 sm:table-cell">
                    {a.checked_in_at ? new Date(a.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–'}
                  </td>
                  <td className="py-2 text-right">
                    {!a.is_leader && (
                      <button
                        type="button"
                        onClick={() => setToRemove(a)}
                        className="rounded-lg px-2 py-1 font-semibold text-[#8A0F4B] underline underline-offset-2 hover:bg-[#B01560]/10"
                      >
                        Remove<span className="sr-only"> {a.name}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Danger zone */}
      <section aria-labelledby="reset-title" className="card border-[#B01560]">
        <h3 id="reset-title" className="label text-[#8A0F4B]">
          Reset all assignments
        </h3>
        <p className="mt-2 text-sm text-navy/80">
          Clears every guest&apos;s team and check-in time. Leaders stay on their teams. Use this after a rehearsal.
        </p>
        <Button className="mt-3 bg-[#B01560] hover:bg-navy" onClick={() => setConfirmReset(true)}>
          Reset teams…
        </Button>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset all teams?"
        confirmLabel="Reset teams"
        busy={busy}
        onConfirm={() => void doReset()}
        onCancel={() => setConfirmReset(false)}
      >
        This clears the team of all {assignedGuests} assigned guests so everyone can spin again. Leaders stay on their
        teams. It can&apos;t be undone.
      </ConfirmDialog>

      <ConfirmDialog
        open={toRemove != null}
        title={`Remove ${toRemove?.name ?? ''}?`}
        confirmLabel="Remove"
        busy={busy}
        onConfirm={() => void doRemove()}
        onCancel={() => setToRemove(null)}
      >
        They&apos;ll disappear from the roster and their team. You can add them again later.
      </ConfirmDialog>
    </div>
  )
}
