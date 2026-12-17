import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useTeamsLive } from '../../hooks/useTeamsLive'
import type { Attendee, Team } from '../../lib/database.types'
import { byName, matchesName } from '../../lib/search'
import {
  addAttendees,
  countByTeam,
  reassign,
  membersOf,
  removeAttendee,
  renameTeam,
  resetTeams,
  setLeader,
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
  const assignedGuests = attendees.filter((a) => a.team_id != null).length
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
      () => (team ? `${a.name} moved to ${team.name}.` : `${a.name} no longer has a team.`),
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
      (n) => `Reset done: ${n} ${n === 1 ? 'person' : 'people'} cleared, leaders too.`,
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
          Teams, names and leaders
        </h3>
        <p className="mt-1 text-sm text-navy/80">
          Rename a team any time. Once a team has picked its leader, choose them here; it shows on every screen.
        </p>
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {teams.map((t) => (
            <TeamEditor
              key={t.id}
              team={t}
              members={membersOf(t, attendees)}
              count={counts.get(t.id) ?? 0}
              onRename={(name) =>
                run(
                  async () => {
                    const row = await renameTeam(pin, t.id, name)
                    await data.reload()
                    return row
                  },
                  (row) => `Renamed to ${row.name}.`,
                )
              }
              onLeader={(id) =>
                run(
                  async () => {
                    await setLeader(pin, t.id, id)
                    await data.reload()
                  },
                  () => {
                    const who = attendees.find((a) => a.id === id)
                    return who ? `${who.name} is now leader of ${t.name}.` : `${t.name} has no leader now.`
                  },
                )
              }
            />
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
                      disabled={rowBusy === a.id}
                      onChange={(e) => void changeTeam(a, e.target.value)}
                      className="rounded-lg border-2 border-navy bg-white px-2 py-1 disabled:opacity-60"
                    >
                      <option value="">No team</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="hidden py-2 pr-3 text-navy/80 sm:table-cell">
                    {a.checked_in_at ? new Date(a.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–'}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setToRemove(a)}
                      className="rounded-lg px-2 py-1 font-semibold text-[#8A0F4B] underline underline-offset-2 hover:bg-[#B01560]/10"
                    >
                      Remove<span className="sr-only"> {a.name}</span>
                    </button>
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
          Clears everyone&apos;s team, check-in time and leader role. Team names stay. Use this after a rehearsal.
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
        This clears the team of all {assignedGuests} assigned guests, and every leader, so everyone can spin again. Team
        names stay. It can&apos;t be undone.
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

type EditorProps = {
  team: Team
  members: Attendee[]
  count: number
  onRename: (name: string) => Promise<boolean>
  onLeader: (attendeeId: string | null) => Promise<boolean>
}

/** One team's name field and leader picker. */
function TeamEditor({ team, members, count, onRename, onLeader }: EditorProps) {
  const [name, setName] = useState(team.name)
  const [saving, setSaving] = useState(false)
  const [editedFrom, setEditedFrom] = useState(team.name)
  // Follow renames made elsewhere unless this field has unsaved typing.
  if (team.name !== editedFrom) {
    setEditedFrom(team.name)
    if (name === editedFrom) setName(team.name)
  }
  const leader = members.find((m) => m.is_leader)
  const dirty = name.trim() !== team.name

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!dirty || !name.trim()) return
    setSaving(true)
    await onRename(name)
    setSaving(false)
  }

  async function pick(value: string) {
    setSaving(true)
    await onLeader(value || null)
    setSaving(false)
  }

  return (
    <li className="rounded-2xl border-2 border-navy p-3">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border-2 border-navy" style={{ background: team.color }} />
        <span className="label text-[10px] text-navy/70">
          {count} {count === 1 ? 'member' : 'members'}
        </span>
      </div>
      <form onSubmit={save} className="mt-2 flex gap-2">
        <label htmlFor={`team-name-${team.id}`} className="sr-only">
          Name of team {team.id}
        </label>
        <input
          id={`team-name-${team.id}`}
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border-2 border-navy bg-cream px-3 py-2 font-bold"
        />
        <Button type="submit" variant="secondary" disabled={saving || !dirty || !name.trim()}>
          Save
        </Button>
      </form>
      <label htmlFor={`team-leader-${team.id}`} className="mt-3 block text-sm font-semibold">
        Leader
      </label>
      <select
        id={`team-leader-${team.id}`}
        value={leader?.id ?? ''}
        disabled={saving || members.length === 0}
        onChange={(e) => void pick(e.target.value)}
        className="mt-1 w-full rounded-lg border-2 border-navy bg-white px-2 py-2 disabled:opacity-60"
      >
        <option value="">{members.length ? 'Not chosen yet' : 'No members yet'}</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </li>
  )
}
