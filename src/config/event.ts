/** Single source of truth for the event facts shown across the site. */
export const EVENT = {
  title: "Let's Get Groovy This Christmas!",
  host: 'Sprig',
  timeZone: 'Asia/Colombo',
  // ISO strings with explicit +05:30 offset so they are correct in any browser timezone.
  startsAt: '2026-12-18T10:00:00+05:30',
  endsAt: '2026-12-18T16:00:00+05:30',
  venue: {
    name: 'Tilapiya',
    city: 'Colombo',
    mapsUrl: 'https://share.google/5WXntFQexjHwJhRBF',
  },
  intro:
    "It's that time of year again, team! Sprig's official Christmas party is here, and this year we're dusting off the disco ball and going full retro.",
  dressCode:
    'Pull out your best retro look: sequins, flares, big collars, anything goes. The groovier, the better!',
  teamLeaders: ['Kaush', 'Chris', 'Sajith', 'Lihini', 'Salmi'],
} as const

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: EVENT.timeZone, ...opts })

/** "Friday 18 December 2026" */
export function formatEventDate(): string {
  return fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(EVENT.startsAt))
    .replace(',', '')
}

/** "10:00 AM to 4:00 PM" in Colombo time */
export function formatEventTimeRange(): string {
  const t = fmt({ hour: 'numeric', minute: '2-digit', hour12: true })
  const up = (s: string) => s.toUpperCase().replace(/ /g, ' ')
  return `${up(t.format(new Date(EVENT.startsAt)))} to ${up(t.format(new Date(EVENT.endsAt)))}`
}

/** Google Calendar "add event" link (no API key, opens in the user's calendar). */
export function googleCalendarUrl(): string {
  const toUtc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${EVENT.host} Christmas Party: ${EVENT.title}`,
    dates: `${toUtc(EVENT.startsAt)}/${toUtc(EVENT.endsAt)}`,
    ctz: EVENT.timeZone,
    location: `${EVENT.venue.name}, ${EVENT.venue.city}`,
    details: `${EVENT.intro}\n\nDress code: ${EVENT.dressCode}\n\nMap: ${EVENT.venue.mapsUrl}`,
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
