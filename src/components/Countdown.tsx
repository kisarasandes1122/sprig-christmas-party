import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { EVENT_END_MS, EVENT_START_MS } from '../config/event'
import { useNow } from '../hooks/useNow'
import { countdownParts, partyPhase } from '../lib/time'

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="chrome-tile mx-auto max-w-lg px-6 py-6 text-center" role="status">
      {children}
    </div>
  )
}

/**
 * Countdown to the party start. Three states: before (ticking tiles),
 * live (10:00 to 16:00 Colombo), after (thank-you + photos link).
 * Uses absolute instants, so it's right in any device timezone.
 */
export function Countdown() {
  const now = useNow()
  const phase = partyPhase(now, EVENT_START_MS, EVENT_END_MS)

  if (phase === 'live') {
    return (
      <Message>
        <p className="font-display text-3xl font-black text-navy italic sm:text-5xl">
          The party is ON! <span aria-hidden="true">🪩</span>
        </p>
        <p className="label mt-3 text-navy">Get down to the dance floor</p>
      </Message>
    )
  }

  if (phase === 'after') {
    return (
      <Message>
        <p className="font-display text-3xl font-black text-navy italic sm:text-4xl">Thanks for grooving with us!</p>
        <p className="mt-2 font-medium text-navy">What a night. Relive it in the photo dump.</p>
        <Link to="/photos" className="btn-primary mt-5">
          See the photos
        </Link>
      </Message>
    )
  }

  const p = countdownParts(now, EVENT_START_MS)
  const cells: [string, number][] = [
    ['Days', p.days],
    ['Hours', p.hours],
    ['Mins', p.minutes],
    ['Secs', p.seconds],
  ]

  return (
    <div>
      <p className="label mb-3 text-center text-navy">The countdown is on</p>
      {/* Screen readers get one tidy sentence instead of four ticking numbers. */}
      <p className="sr-only">
        {p.days} days, {p.hours} hours and {p.minutes} minutes until the party.
      </p>
      <ul className="grid grid-cols-4 gap-2 sm:gap-4" aria-hidden="true">
        {cells.map(([label, value]) => (
          <li key={label} className="chrome-tile flex flex-col items-center px-1 py-3 sm:py-5">
            <span className="font-display text-[2rem] leading-none font-black text-navy tabular-nums italic sm:text-6xl">
              {String(value).padStart(2, '0')}
            </span>
            <span className="label mt-2 text-[10px] text-navy sm:text-xs">{label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
