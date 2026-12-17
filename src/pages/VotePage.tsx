import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { PageHeader } from '../components/PageHeader'
import { Confetti } from '../components/teams/Confetti'
import { Button } from '../components/ui/Button'
import { ChromeText } from '../components/ui/ChromeText'
import { useBigScreen } from '../hooks/useBigScreen'
import { useTeamsLive } from '../hooks/useTeamsLive'
import type { Attendee, Gender, VotePublicState } from '../lib/database.types'
import { byName, matchesName } from '../lib/search'
import { toApiError } from '../lib/teamsApi'
import { CATEGORIES, castVote, fetchVoteState, loadPicks, loadVoter, savePicks, saveVoter, type MyPicks } from '../lib/voteApi'

const POLL_MS = 10_000

/** Voting status and (after Reveal) winners. Polled: votes are private, so no realtime. */
function useVoteState() {
  const [state, setState] = useState<VotePublicState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      setState(await fetchVoteState())
      setError(null)
    } catch (err) {
      setError(toApiError(err).message)
    }
  }, [])
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0)
    const timer = window.setInterval(() => void load(), POLL_MS)
    const onVisible = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])
  return { state, error, reload: load }
}

export default function VotePage() {
  const [params] = useSearchParams()
  useBigScreen(params.get('mode') === 'screen')
  const { state, error, reload } = useVoteState()
  const { attendees, status: peopleStatus } = useTeamsLive()
  const here = useMemo(() => attendees.filter((a) => a.checked_in_at).sort(byName), [attendees])
  const [voterId, setVoterId] = useState<string | null>(loadVoter)
  const [picks, setPicks] = useState<MyPicks>(loadPicks)
  const voter = here.find((a) => a.id === voterId)

  const chooseVoter = (id: string | null) => {
    saveVoter(id)
    setVoterId(id)
    setPicks({})
  }

  return (
    <>
      <PageHeader eyebrow="Best outfit" title="Vote" />
      <div className="mx-auto max-w-3xl px-5 pb-16">
        {error && !state && (
          <div role="alert" className="card mx-auto max-w-md text-center">
            <p className="font-bold">Can&apos;t load the vote right now.</p>
            <p className="mt-2 text-sm text-navy/80">{error}</p>
            <Button className="mt-4" onClick={() => void reload()}>
              Try again
            </Button>
          </div>
        )}
        {!state && !error && <div className="h-40 animate-pulse rounded-3xl border-2 border-navy/20 bg-white/60" aria-busy="true" />}

        {state?.status === 'revealed' && <Winners state={state} />}

        {state?.status === 'closed' && (
          <div className="card text-center">
            <p className="font-display text-3xl font-black italic">Voting opens soon</p>
            <p className="mt-2 text-navy/80">
              Two awards tonight: <strong>Best outfit, Men</strong> and <strong>Best outfit, Women</strong>. Keep this page open; it
              updates by itself.
            </p>
          </div>
        )}

        {state?.status === 'open' &&
          (voter ? (
            <div className="space-y-6">
              <p className="text-center">
                Voting as <strong>{voter.name}</strong> ·{' '}
                <button type="button" className="font-semibold underline underline-offset-2" onClick={() => chooseVoter(null)}>
                  Not you?
                </button>
              </p>
              {CATEGORIES.map((c) => (
                <CategoryCard
                  key={c.id}
                  category={c.id}
                  title={c.title}
                  voter={voter}
                  nominees={here.filter((a) => a.gender === c.id)}
                  pick={picks[c.id]}
                  onVoted={(nomineeId) => {
                    const next = { ...picks, [c.id]: nomineeId }
                    savePicks(next)
                    setPicks(next)
                  }}
                  onUnknownVoter={() => chooseVoter(null)}
                />
              ))}
              <p className="text-center text-sm text-navy/80">You can change your votes until voting closes. Winners are revealed at the end.</p>
            </div>
          ) : voterId && peopleStatus === 'loading' ? (
            <div className="h-40 animate-pulse rounded-3xl border-2 border-navy/20 bg-white/60" aria-busy="true" />
          ) : (
            <WhoAreYou people={here} loading={peopleStatus === 'loading'} onPick={chooseVoter} />
          ))}
      </div>
    </>
  )
}

/* Step 1: pick your own name ----------------------------------------------- */

function WhoAreYou({ people, loading, onPick }: { people: Attendee[]; loading: boolean; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const hits = query.trim() ? people.filter((a) => matchesName(a.name, query)).slice(0, 8) : []
  return (
    <section aria-labelledby="who-title" className="card">
      <h2 id="who-title" className="font-display text-3xl font-black italic">
        Who are you?
      </h2>
      <p className="mt-1 text-navy/80">Find your own name first. Only people who&apos;ve checked in can vote.</p>
      <label htmlFor="who-search" className="sr-only">
        Your name
      </label>
      <input
        id="who-search"
        type="search"
        autoComplete="off"
        placeholder="Start typing your name"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mt-4 w-full rounded-2xl border-2 border-navy bg-cream px-4 py-3 text-lg"
      />
      {loading && <p className="mt-3 text-sm text-navy/70">Loading names…</p>}
      {query.trim() && !loading && (
        <ul className="mt-3 space-y-2" aria-label="Matching names">
          {hits.length === 0 && <li className="text-navy/80">No one matches “{query.trim()}”. Checked in at the door yet?</li>}
          {hits.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => onPick(a.id)}
                className="w-full rounded-2xl border-2 border-navy bg-white px-4 py-3 text-left font-bold hover:bg-electric/10"
              >
                I&apos;m {a.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* Step 2: one card per category ---------------------------------------------- */

type CardProps = {
  category: Gender
  title: string
  voter: Attendee
  nominees: Attendee[]
  pick: string | undefined
  onVoted: (nomineeId: string) => void
  onUnknownVoter: () => void
}

function CategoryCard({ category, title, voter, nominees, pick, onVoted, onUnknownVoter }: CardProps) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const picked = nominees.find((n) => n.id === pick)
  const shown = nominees.filter((n) => matchesName(n.name, query))

  async function vote(n: Attendee) {
    setBusy(n.id)
    setMessage(null)
    try {
      await castVote(voter.id, category, n.id)
      onVoted(n.id)
      setMessage({ tone: 'ok', text: n.id === voter.id ? 'Voted for yourself. Bold move!' : `Voted for ${n.name}.` })
    } catch (err) {
      const e = toApiError(err)
      if (e.hint === 'unknown_voter') onUnknownVoter()
      setMessage({ tone: 'error', text: e.message })
    }
    setBusy(null)
  }

  const id = `cat-${category}`
  return (
    <section aria-labelledby={`${id}-title`} className="card">
      <h2 id={`${id}-title`} className="font-display text-3xl font-black italic">
        {title}
      </h2>
      <p className="mt-1 text-navy/80">{picked ? <>Your vote: <strong>{picked.name}</strong>. Tap someone else to change it.</> : 'Tap a name to vote.'}</p>
      {nominees.length > 8 && (
        <>
          <label htmlFor={`${id}-search`} className="sr-only">
            Search {title}
          </label>
          <input
            id={`${id}-search`}
            type="search"
            autoComplete="off"
            placeholder="Search names"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="mt-3 w-full rounded-xl border-2 border-navy bg-cream px-3 py-2"
          />
        </>
      )}
      {nominees.length === 0 ? (
        <p className="mt-3 text-sm text-navy/70 italic">No one in this category yet. The organisers are on it.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label={`${title} nominees`}>
          {shown.map((n) => {
            const mine = n.id === pick
            return (
              <li key={n.id}>
                <button
                  type="button"
                  aria-pressed={mine}
                  disabled={busy != null}
                  onClick={() => void vote(n)}
                  className={`w-full rounded-2xl border-2 border-navy px-3 py-3 text-left font-bold [overflow-wrap:anywhere] transition-colors disabled:opacity-60 ${
                    mine ? 'bg-electric text-white' : 'bg-white hover:bg-electric/10'
                  }`}
                >
                  {mine && <span aria-hidden="true">✓ </span>}
                  {n.name}
                  {n.id === voter.id && <span className="ml-1 text-xs font-semibold opacity-80">(you)</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-3 font-semibold ${message.tone === 'error' ? 'text-[#8A0F4B]' : 'text-navy'}`}>
          {message.text}
        </p>
      )}
    </section>
  )
}

/* After Reveal ------------------------------------------------------------------ */

function Winners({ state }: { state: VotePublicState }) {
  return (
    <section aria-labelledby="winners-title" className="relative overflow-hidden rounded-3xl bg-navy px-5 py-10 text-center text-white">
      <div className="mirror-grid absolute inset-0 opacity-40" aria-hidden="true" />
      <div className="blue-glow absolute inset-0" aria-hidden="true" />
      <Confetti colors={['#ffffff', '#1E5BFF', '#D6247F', '#D99A00']} count={70} />
      <div className="relative">
        <h2 id="winners-title">
          <ChromeText as="span" className="text-[clamp(2.5rem,10vw,5rem)] leading-none">
            BEST OUTFIT
          </ChromeText>
        </h2>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {CATEGORIES.map((c) => {
            const people = state.winners?.[c.id] ?? []
            return (
              <div key={c.id}>
                <p className="label text-silver">{c.title.replace('Best outfit: ', '')}</p>
                {people.length === 0 ? (
                  <p className="mt-2 text-silver">No votes</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {people.map((p) => (
                      <li key={p.id} className="font-display text-4xl font-black italic">
                        {p.name}
                        <span className="label mt-1 block text-xs text-silver not-italic">
                          {p.votes} {p.votes === 1 ? 'vote' : 'votes'}
                          {people.length > 1 ? ' · tie!' : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
        <p className="mt-8 text-silver">
          {state.voters} {state.voters === 1 ? 'person' : 'people'} voted. Thank you!
        </p>
      </div>
    </section>
  )
}
