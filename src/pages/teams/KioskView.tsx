import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useBigScreen } from '../../hooks/useBigScreen'
import { Link } from 'react-router'
import { KioskConnectionBanner } from '../../components/ConnectionBanner'
import { PinGate } from '../../components/PinGate'
import { Sparkle } from '../../components/Sparkle'
import { Confetti } from '../../components/teams/Confetti'
import { TeamRoster } from '../../components/teams/TeamRoster'
import { TeamWheel, type TeamWheelHandle } from '../../components/teams/TeamWheel'
import { Button } from '../../components/ui/Button'
import { ChromeText } from '../../components/ui/ChromeText'
import { useTeamsLive } from '../../hooks/useTeamsLive'
import type { Attendee, Team } from '../../lib/database.types'
import { fanfare, tick, unlockAudio } from '../../lib/sound'
import { byName, matchesName } from '../../lib/search'
import { addWalkin, assignTeam, eligibleTeamIds, membersOf, toApiError } from '../../lib/teamsApi'

const RESET_MS = 8000
const SOUND_KEY = 'sprig-kiosk-sound'

type Phase =
  | { kind: 'pick' }
  | { kind: 'walkin' }
  | { kind: 'ready'; person: Attendee }
  | { kind: 'spinning'; person: Attendee }
  | { kind: 'reveal'; person: Attendee; team: Team; already: boolean }

export default function KioskView() {
  useBigScreen() // readable from across the room when it's on a projector or big screen
  return (
    <div className="mirror-grid fixed inset-0 z-50 overflow-y-auto bg-cream">
      <PinGate
        title="Team wheel kiosk"
        intro="Enter the admin PIN to run the team wheel on this device."
      >
        {(pin, lock) => <Kiosk pin={pin} lock={lock} />}
      </PinGate>
    </div>
  )
}

function initialSound(): boolean {
  try {
    const saved = localStorage.getItem(SOUND_KEY) // a preference, not a secret
    if (saved) return saved === 'on'
  } catch {
    /* ignore */
  }
  // Off by default on phones/tablets.
  return !window.matchMedia('(pointer: coarse)').matches
}

function Kiosk({ pin, lock }: { pin: string; lock: () => void }) {
  const data = useTeamsLive()
  const { teams, attendees } = data
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' })
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [frozenFull, setFrozenFull] = useState<Set<number> | null>(null)
  const [sound, setSound] = useState(initialSound)
  const wheel = useRef<TeamWheelHandle>(null)
  const busy = useRef(false)

  const unassigned = useMemo(() => attendees.filter((a) => !a.team_id && !a.is_leader).sort(byName), [attendees])
  const matches = useMemo(() => unassigned.filter((a) => matchesName(a.name, query)), [unassigned, query])
  const checkedIn = attendees.filter((a) => a.team_id != null).length

  const fullNow = useMemo(() => {
    if (!teams.length) return new Set<number>()
    const eligible = eligibleTeamIds(teams, attendees)
    return new Set(teams.filter((t) => !eligible.has(t.id)).map((t) => t.id))
  }, [teams, attendees])

  function reset() {
    busy.current = false
    setPhase({ kind: 'pick' })
    setQuery('')
    setError(null)
    setFrozenFull(null)
  }

  function toggleSound() {
    setSound((s) => {
      try {
        localStorage.setItem(SOUND_KEY, s ? 'off' : 'on')
      } catch {
        /* ignore */
      }
      return !s
    })
  }

  async function spin(person: Attendee) {
    if (busy.current) return // no double taps
    busy.current = true
    if (sound) unlockAudio()
    setError(null)
    setFrozenFull(fullNow)
    setPhase({ kind: 'spinning', person })

    // 1. The server decides. The wheel never does.
    let teamId: number
    let already = false
    try {
      const result = await assignTeam(pin, person.id)
      teamId = result.team.id
      const eligible = new Set(result.eligible_team_ids)
      setFrozenFull(new Set(teams.filter((t) => !eligible.has(t.id)).map((t) => t.id)))
      data.upsertLocal({ ...person, team_id: teamId, checked_in_at: new Date().toISOString() })
    } catch (err) {
      const e = toApiError(err)
      if (e.kind === 'already_assigned' && e.teamId) {
        // Spinning twice never changes a team: show the one they already have.
        // (Also covers a retry after a lost response: the first call did land.)
        teamId = e.teamId
        already = true
        setFrozenFull(new Set())
      } else {
        busy.current = false
        setFrozenFull(null)
        if (e.kind === 'bad_pin') {
          lock()
          return
        }
        setError(e.kind === 'network' ? `${e.message} Retrying is safe: nobody can end up on two teams.` : e.message)
        setPhase({ kind: 'ready', person })
        return
      }
    }

    // 2. The wheel only reveals it.
    await wheel.current?.spinTo(teamId, { onTick: sound ? tick : undefined })
    if (sound) fanfare()
    const team = teams.find((t) => t.id === teamId)!
    setPhase({ kind: 'reveal', person: { ...person, team_id: teamId }, team, already })
  }

  // Reveal: back to the name picker after 8 s (or on tap).
  useEffect(() => {
    if (phase.kind !== 'reveal') return
    const t = window.setTimeout(reset, RESET_MS)
    return () => window.clearTimeout(t)
  }, [phase])

  if (data.status === 'loading') {
    return <p className="label grid min-h-full place-items-center text-navy/70">Loading guest list…</p>
  }
  if (data.status === 'error') {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="card max-w-md text-center" role="alert">
          <p className="font-bold">Can&apos;t load the guest list.</p>
          <p className="mt-2 text-sm text-navy/80">{data.error}</p>
          <Button className="mt-4" onClick={() => void data.reload()}>
            Retry
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <KioskConnectionBanner live={data.live} />
      {/* Kiosk toolbar */}
      <div className="flex items-center gap-2 py-2 text-sm whitespace-nowrap">
        <p className="label mr-auto truncate text-[0.625rem] text-navy/80">
          {checkedIn}/{attendees.length} <span className="hidden sm:inline">checked</span> in
          {!data.live && <span className="ml-2 normal-case">(reconnecting…)</span>}
        </p>
        <button type="button" onClick={toggleSound} aria-pressed={sound} className="rounded-full border-2 border-navy bg-white px-3 py-1 font-bold">
          <span aria-hidden="true">{sound ? '🔊' : '🔇'}</span>
          <span className="sr-only sm:not-sr-only sm:ml-1">Sound {sound ? 'on' : 'off'}</span>
        </button>
        <button type="button" onClick={lock} className="rounded-full border-2 border-navy bg-white px-3 py-1 font-bold">
          Lock
        </button>
        <Link to="/teams" className="rounded-full border-2 border-navy bg-white px-3 py-1 font-bold">
          Exit
        </Link>
      </div>

      {phase.kind === 'pick' && (
        <PickName
          matches={matches}
          anyUnassigned={unassigned.length > 0}
          query={query}
          setQuery={setQuery}
          onPick={(person) => setPhase({ kind: 'ready', person })}
          onWalkin={() => setPhase({ kind: 'walkin' })}
        />
      )}

      {phase.kind === 'walkin' && (
        <WalkinForm
          pin={pin}
          initialName={query}
          onBack={() => setPhase({ kind: 'pick' })}
          onAdded={(person) => {
            data.upsertLocal(person)
            setPhase({ kind: 'ready', person })
          }}
          onBadPin={lock}
        />
      )}

      {(phase.kind === 'ready' || phase.kind === 'spinning' || phase.kind === 'reveal') && (
        <section className="flex flex-1 flex-col items-center text-center" aria-labelledby="spin-title">
          <p className="label mt-2 text-electric-ink">Hi, {phase.person.name}!</p>
          <h1 id="spin-title" className="mt-1">
            <ChromeText as="span" className="text-[clamp(2.6rem,9vw,4.5rem)] uppercase">
              Spin it!
            </ChromeText>
          </h1>
          <div className="relative mt-3 w-[min(92vw,50vh,35rem)]">
            <div aria-hidden="true" className="blue-glow absolute -inset-[12%] -z-10" />
            <Sparkle size={28} className="absolute -top-1 -left-2" />
            <Sparkle size={20} color="electric" className="absolute top-[18%] -right-3" style={{ animationDelay: '0.8s' }} />
            <Sparkle size={24} className="absolute -right-1 bottom-[6%]" style={{ animationDelay: '1.4s' }} />
            <TeamWheel ref={wheel} teams={teams} full={frozenFull ?? fullNow} />
          </div>
          {(frozenFull ?? fullNow).size > 0 && (
            <p className="mt-2 text-xs text-navy/80">
              Grey slices are one person ahead, so the wheel skips them this round to keep teams even.
            </p>
          )}

          {error && (
            <div role="alert" className="mt-3 w-full max-w-md rounded-2xl border-2 border-[#B01560] bg-white p-3 text-sm font-semibold text-[#8A0F4B]">
              {error}
            </div>
          )}

          <Button
            onClick={() => void spin(phase.person)}
            disabled={phase.kind !== 'ready'}
            className="mt-4 min-w-[min(80vw,320px)] py-4 text-2xl tracking-[0.3em]"
          >
            {phase.kind === 'spinning' ? 'Spinning…' : error ? 'Try again' : 'Spin'}
          </Button>
          {phase.kind === 'ready' && (
            <button type="button" onClick={reset} className="mt-3 text-sm font-semibold underline underline-offset-4">
              Not {phase.person.name}? Go back
            </button>
          )}
        </section>
      )}

      {phase.kind === 'reveal' && (
        <Reveal
          team={phase.team}
          person={phase.person}
          already={phase.already}
          members={membersOf(phase.team, attendees)}
          colors={teams.map((t) => t.color)}
          onDone={reset}
        />
      )}
    </div>
  )
}

function PickName(props: {
  matches: Attendee[]
  anyUnassigned: boolean
  query: string
  setQuery: (q: string) => void
  onPick: (a: Attendee) => void
  onWalkin: () => void
}) {
  const { matches, anyUnassigned, query, setQuery, onPick, onWalkin } = props
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="pick-title">
      <div className="mt-2 text-center">
        <p className="label text-electric-ink">Welcome to the party!</p>
        <h1 id="pick-title" className="mt-1">
          <ChromeText as="span" className="text-[clamp(2.4rem,8vw,4rem)]">
            Find your name
          </ChromeText>
        </h1>
      </div>
      <label htmlFor="kiosk-search" className="sr-only">
        Search your name
      </label>
      <input
        id="kiosk-search"
        type="search"
        autoComplete="off"
        autoFocus
        placeholder="Start typing your name…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mt-5 w-full rounded-2xl border-2 border-navy bg-white px-5 py-4 text-xl font-semibold shadow-[4px_4px_0_0_var(--color-navy)] placeholder:text-navy/50 focus:outline-none focus-visible:ring-4 focus-visible:ring-electric/40"
      />
      <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-label="Guests without a team">
        {matches.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => onPick(a)}
              className="w-full rounded-2xl border-2 border-navy bg-white px-4 py-3.5 text-left text-lg font-bold transition-colors hover:bg-electric hover:text-white focus-visible:bg-electric focus-visible:text-white focus-visible:outline-none"
            >
              {a.name}
            </button>
          </li>
        ))}
      </ul>
      {matches.length === 0 && (
        <p className="mt-6 text-center text-navy/80">
          {anyUnassigned ? `No one called “${query.trim()}” is waiting for a team.` : 'Everyone on the list has a team!'}
        </p>
      )}
      <div className="mt-6 pb-4 text-center">
        <Button variant="secondary" onClick={onWalkin}>
          I&apos;m not on the list
        </Button>
      </div>
    </section>
  )
}

function WalkinForm(props: {
  pin: string
  initialName: string
  onBack: () => void
  onAdded: (a: Attendee) => void
  onBadPin: () => void
}) {
  const [name, setName] = useState(props.initialName.trim())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      props.onAdded(await addWalkin(props.pin, name))
    } catch (err) {
      const apiErr = toApiError(err)
      if (apiErr.kind === 'bad_pin') return props.onBadPin()
      setError(apiErr.kind === 'duplicate' ? 'That name is already on the list. Go back and search for it.' : apiErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-8 w-full max-w-md text-center">
      <h1 className="font-display text-3xl font-black italic">Welcome aboard!</h1>
      <p className="mt-2 text-navy/80">Type your name as you'd like it on the team list.</p>
      <label htmlFor="walkin-name" className="label mt-5 block text-electric-ink">
        Your name
      </label>
      <input
        id="walkin-name"
        autoFocus
        autoComplete="off"
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="mt-2 w-full rounded-2xl border-2 border-navy bg-cream px-4 py-3 text-center text-xl font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-electric/40"
      />
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-[#8A0F4B]">
          {error}
        </p>
      )}
      <Button type="submit" block className="mt-5" disabled={busy || !name.trim()}>
        {busy ? 'Adding…' : 'Add me and spin'}
      </Button>
      <button type="button" onClick={props.onBack} className="mt-4 text-sm font-semibold underline underline-offset-4">
        Back to the list
      </button>
    </form>
  )
}

function Reveal(props: {
  team: Team
  person: Attendee
  already: boolean
  members: Attendee[]
  colors: string[]
  onDone: () => void
}) {
  const { team, person, already, members, colors, onDone } = props
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => done.current?.focus(), [])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reveal-title"
      onClick={onDone}
      className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-navy/90 p-4"
    >
      <Confetti colors={[...colors, team.color]} />
      <div className="relative w-full max-w-md text-center" onClick={(e) => e.stopPropagation()}>
        <p className="label text-white" aria-live="polite">
          {already ? `${person.name}, you already have a team` : `${person.name}, you're in!`}
        </p>
        <h2 id="reveal-title" className="mt-2 mb-4">
          <ChromeText as="span" className="text-[clamp(2.2rem,9vw,3.6rem)] leading-[1.05]">
            {`Welcome to Team ${team.leader}!`}
          </ChromeText>
        </h2>
        <TeamRoster team={team} members={members} highlight={new Set([person.id])} className="text-left" />
        <div className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-white/25" aria-hidden="true">
          <div
            className="absolute inset-0 origin-left bg-white motion-reduce:hidden"
            style={{ animation: `shrink-x ${RESET_MS}ms linear forwards` }}
          />
        </div>
        <Button ref={done} variant="secondary" className="mt-4" onClick={onDone}>
          Next guest
        </Button>
      </div>
    </div>
  )
}
