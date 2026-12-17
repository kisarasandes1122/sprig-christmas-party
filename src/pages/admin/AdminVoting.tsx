import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useTeamsLive } from '../../hooks/useTeamsLive'
import type { Attendee, Gender, VoteResults, VoteStatus } from '../../lib/database.types'
import { byName, matchesName } from '../../lib/search'
import { toApiError } from '../../lib/teamsApi'
import { CATEGORIES, deleteVote, fetchVoteResults, setGender, setVoteStatus } from '../../lib/voteApi'

type Props = { pin: string; lock: () => void }

const STATUS: { id: VoteStatus; label: string; help: string }[] = [
  { id: 'closed', label: 'Closed', help: 'Guests see "Voting opens soon".' },
  { id: 'open', label: 'Open', help: 'Guests can vote and change their votes.' },
  { id: 'revealed', label: 'Reveal winners', help: 'Voting stops; everyone sees the winners.' },
]

export function AdminVoting({ pin, lock }: Props) {
  const people = useTeamsLive()
  const [results, setResults] = useState<VoteResults | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmReveal, setConfirmReveal] = useState(false)

  /** Run a PIN-protected action with consistent error handling. */
  const run = useCallback(
    async <T,>(action: () => Promise<T>, ok?: (r: T) => string): Promise<T | null> => {
      try {
        const r = await action()
        if (ok) setNotice({ tone: 'ok', text: ok(r) })
        return r
      } catch (err) {
        const e = toApiError(err)
        if (e.kind === 'bad_pin') lock()
        setNotice({ tone: 'error', text: e.message })
        return null
      }
    },
    [lock],
  )

  const loadResults = useCallback(async () => {
    const r = await run(() => fetchVoteResults(pin))
    if (r) setResults(r)
  }, [pin, run])

  useEffect(() => {
    const first = window.setTimeout(() => void loadResults(), 0)
    const timer = window.setInterval(() => void loadResults(), 10_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [loadResults])

  async function changeStatus(status: VoteStatus) {
    setBusy(true)
    const r = await run(() => setVoteStatus(pin, status), (s) => (s === 'revealed' ? 'Winners revealed on /vote.' : `Voting is now ${s}.`))
    if (r) await loadResults()
    setBusy(false)
    setConfirmReveal(false)
  }

  const status = results?.status

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display mr-auto text-3xl font-black italic">Best outfit vote</h2>
        <Link to="/vote?mode=screen" className="btn-secondary">
          Open on projector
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

      {/* Status */}
      <section aria-labelledby="vote-status-title" className="card">
        <h3 id="vote-status-title" className="label text-electric-ink">
          Voting status
        </h3>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Voting status">
          {STATUS.map((s) => (
            <Button
              key={s.id}
              variant={status === s.id ? 'primary' : 'secondary'}
              aria-pressed={status === s.id}
              disabled={busy || status == null}
              onClick={() => {
                if (s.id === status) return
                if (s.id === 'revealed') setConfirmReveal(true)
                else void changeStatus(s.id)
              }}
            >
              {s.label}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-sm text-navy/80">{STATUS.find((s) => s.id === status)?.help ?? 'Loading…'}</p>
      </section>

      <GenderTags people={people.attendees} onTag={async (a, g) => {
        const row = await run(() => setGender(pin, a.id, g))
        if (row) {
          people.upsertLocal(row)
          void loadResults()
        }
      }} />

      {/* Results */}
      <section aria-labelledby="vote-results-title" className="card">
        <div className="flex flex-wrap items-center gap-3">
          <h3 id="vote-results-title" className="label mr-auto text-electric-ink">
            Results (admin only)
          </h3>
          <Button variant="secondary" onClick={() => void loadResults()}>
            Refresh
          </Button>
        </div>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          {CATEGORIES.map((c) => {
            const rows = (results?.tallies ?? []).filter((t) => t.category === c.id)
            return (
              <div key={c.id}>
                <h4 className="font-bold">{c.title}</h4>
                {rows.length === 0 ? (
                  <p className="mt-1 text-sm text-navy/70">No votes yet.</p>
                ) : (
                  <ol className="mt-2 space-y-1">
                    {rows.map((t) => (
                      <li key={t.nominee_id} className="flex justify-between gap-3 rounded-lg px-2 py-1 odd:bg-navy/5">
                        <span className="font-semibold">{t.name}</span>
                        <span className="tabular-nums">{t.votes}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )
          })}
        </div>

        <h4 className="mt-6 font-bold">Who voted for whom ({results?.votes.length ?? 0})</h4>
        <div className="mt-2 max-h-[28rem] overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-white">
              <tr className="label border-b-2 border-navy text-[10px]">
                <th scope="col" className="py-2 pr-3">Voter</th>
                <th scope="col" className="py-2 pr-3">Category</th>
                <th scope="col" className="py-2 pr-3">Voted for</th>
                <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {(results?.votes ?? []).map((v) => (
                <tr key={v.id} className="border-b border-navy/10">
                  <td className="py-2 pr-3 font-semibold">{v.voter}</td>
                  <td className="py-2 pr-3">{v.category === 'men' ? 'Men' : 'Women'}</td>
                  <td className="py-2 pr-3">
                    {v.nominee}
                    {v.nominee_id === v.voter_id && <span className="label ml-2 text-[9px] text-navy/70">Self</span>}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await run(() => deleteVote(pin, v.id), () => `Deleted ${v.voter}'s vote.`)
                        if (ok) void loadResults()
                      }}
                      className="rounded-lg px-2 py-1 font-semibold text-[#8A0F4B] underline underline-offset-2 hover:bg-[#B01560]/10"
                    >
                      Delete<span className="sr-only"> {v.voter}&apos;s vote</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={confirmReveal}
        title="Reveal the winners?"
        confirmLabel="Reveal winners"
        busy={busy}
        onConfirm={() => void changeStatus('revealed')}
        onCancel={() => setConfirmReveal(false)}
      >
        Voting stops and every phone and the projector show the winners. You can reopen voting afterwards if needed.
      </ConfirmDialog>
    </div>
  )
}

/* Men / Women tags ------------------------------------------------------------------ */

function GenderTags({ people, onTag }: { people: Attendee[]; onTag: (a: Attendee, g: Gender | null) => Promise<void> }) {
  const [filter, setFilter] = useState('')
  const [untaggedOnly, setUntaggedOnly] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const here = useMemo(() => people.filter((a) => a.checked_in_at), [people])
  const untagged = here.filter((a) => !a.gender).length
  const rows = useMemo(
    () => people.filter((a) => matchesName(a.name, filter) && (!untaggedOnly || !a.gender)).sort(byName),
    [people, filter, untaggedOnly],
  )

  const options: { value: Gender | null; label: string }[] = [
    { value: 'men', label: 'Men' },
    { value: 'women', label: 'Women' },
    { value: null, label: '–' },
  ]

  return (
    <section aria-labelledby="tags-title" className="card">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h3 id="tags-title" className="label text-electric-ink">
            Men / Women categories
          </h3>
          <p className="mt-1 text-sm text-navy/80">
            Each guest appears only in their category. {untagged > 0 ? <strong>{untagged} checked-in {untagged === 1 ? 'guest is' : 'guests are'} untagged.</strong> : 'Everyone checked in is tagged.'}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={untaggedOnly} onChange={(e) => setUntaggedOnly(e.target.checked)} className="h-4 w-4" />
          Untagged only
        </label>
        <label htmlFor="tag-filter" className="sr-only">
          Filter names
        </label>
        <input
          id="tag-filter"
          type="search"
          placeholder="Filter names"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full rounded-xl border-2 border-navy bg-cream px-3 py-2 sm:w-56"
        />
      </div>
      <ul className="mt-4 max-h-[28rem] divide-y divide-navy/10 overflow-auto">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="mr-auto font-semibold">
              {a.name}
              {!a.checked_in_at && <span className="label ml-2 text-[9px] text-navy/60">Not here yet</span>}
            </span>
            <div role="group" aria-label={`Category for ${a.name}`} className="flex gap-1">
              {options.map((o) => {
                const on = (a.gender ?? null) === o.value
                return (
                  <button
                    key={o.label}
                    type="button"
                    aria-pressed={on}
                    disabled={busy === a.id}
                    onClick={async () => {
                      if (on) return
                      setBusy(a.id)
                      await onTag(a, o.value)
                      setBusy(null)
                    }}
                    className={`min-w-14 rounded-lg border-2 border-navy px-2 py-1 text-sm font-bold disabled:opacity-60 ${on ? 'bg-navy text-white' : 'bg-white hover:bg-electric/10'}`}
                  >
                    {o.label}
                  </button>
                )
              })}
            </div>
          </li>
        ))}
        {rows.length === 0 && <li className="py-2 text-sm text-navy/70">No one matches.</li>}
      </ul>
    </section>
  )
}
