import { useEffect, useState } from 'react'
import { EVENT } from '../config/event'

type Parts = { days: number; hours: number; minutes: number; seconds: number }

function partsUntil(target: number, now: number): Parts | null {
  const diff = target - now
  if (diff <= 0) return null
  const s = Math.floor(diff / 1000)
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  }
}

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

export function Countdown() {
  const now = useNow()
  const start = Date.parse(EVENT.startsAt)
  const end = Date.parse(EVENT.endsAt)
  const parts = partsUntil(start, now)

  if (!parts) {
    const live = now < end
    return (
      <p className="label rounded-full border-2 border-navy bg-white px-5 py-3 text-center text-navy shadow-[4px_4px_0_0_var(--color-navy)]">
        {live ? 'The party is on! Get down to the dance floor' : 'Thanks for grooving with us!'}
      </p>
    )
  }

  const cells: [string, number][] = [
    ['Days', parts.days],
    ['Hours', parts.hours],
    ['Mins', parts.minutes],
    ['Secs', parts.seconds],
  ]

  return (
    <div role="timer" aria-label="Countdown to the party">
      <ul className="grid grid-cols-4 gap-2 sm:gap-3">
        {cells.map(([label, value]) => (
          <li
            key={label}
            className="flex flex-col items-center rounded-2xl border-2 border-navy bg-white px-2 py-3 shadow-[4px_4px_0_0_var(--color-navy)] sm:px-4"
          >
            <span className="font-display text-3xl font-black italic text-electric tabular-nums sm:text-5xl">
              {String(value).padStart(2, '0')}
            </span>
            <span className="label mt-1 text-[10px] text-navy sm:text-xs">{label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
