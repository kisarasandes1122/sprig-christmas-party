/**
 * Event-time helpers. Everything works on absolute instants (epoch ms), so
 * results are identical whatever timezone the visitor's device is set to.
 */

export const COLOMBO_OFFSET = '+05:30'

export type PartyPhase = 'before' | 'live' | 'after'

export type CountdownParts = { days: number; hours: number; minutes: number; seconds: number }

/** Which part of the day we're in, relative to the event window [start, end). */
export function partyPhase(now: number, start: number, end: number): PartyPhase {
  if (now < start) return 'before'
  if (now < end) return 'live'
  return 'after'
}

/** Whole days/hours/minutes/seconds until `target` (all zero once reached). */
export function countdownParts(now: number, target: number): CountdownParts {
  const total = Math.max(0, Math.floor((target - now) / 1000))
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  }
}

/**
 * Parse a `?now=` override. A value without a timezone is read as Colombo
 * local time, so `?now=2026-12-18T11:00` means 11:00 AM at the venue.
 * Accepts `YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`, `...:ss`, with optional `Z`/offset.
 * Returns epoch ms, or null if the value isn't a valid date.
 */
export function parseNowOverride(value: string | null | undefined): number | null {
  if (!value) return null
  const v = value.trim().replace(' ', '+') // "+05:30" arrives as " 05:30" from a query string
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/i.exec(v)
  if (!m) return null
  const [, date, hm = '00:00', sec = ':00', zone] = m
  const tz = zone ? (zone.toUpperCase() === 'Z' ? 'Z' : zone.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2')) : COLOMBO_OFFSET
  const ms = Date.parse(`${date}T${hm}${sec}${tz}`)
  return Number.isNaN(ms) ? null : ms
}
