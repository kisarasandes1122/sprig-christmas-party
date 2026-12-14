import { buildIcs } from '../lib/ics'

/**
 * TODO(venue): confirm the venue address text. It's used for the map embed
 * search, the directions link, and the calendar LOCATION. Replace with the
 * full street address if "Tilapiya, Colombo" finds the wrong place.
 */
export const VENUE_ADDRESS = 'Tilapiya, Colombo, Sri Lanka'

/** Single source of truth for the event facts shown across the site. */
export const EVENT = {
  title: "Let's Get Groovy This Christmas!",
  calendarTitle: "Sprig Christmas Party: Let's Get Groovy",
  host: 'Sprig',
  timeZone: 'Asia/Colombo',
  // ISO strings with explicit +05:30 offset so they are correct in any browser timezone.
  startsAt: '2026-12-18T10:00:00+05:30',
  endsAt: '2026-12-18T16:00:00+05:30',
  venue: {
    name: 'Tilapiya',
    city: 'Colombo',
    address: VENUE_ADDRESS,
    mapsUrl: 'https://share.google/5WXntFQexjHwJhRBF',
  },
  intro:
    "It's that time of year again, team! Sprig's official Christmas party is here, and this year we're dusting off the disco ball and going full retro.",
  dressCode:
    'Pull out your best retro look: sequins, flares, big collars, anything goes. The groovier, the better!',
  signOff: "Get your retro look ready and let's make this Christmas one to remember!",
  teamLeaders: ['Kaush', 'Chris', 'Sajith', 'Lihini', 'Salmi'],
} as const

export const EVENT_START_MS = Date.parse(EVENT.startsAt)
export const EVENT_END_MS = Date.parse(EVENT.endsAt)

/** Static copy of the .ics, served at this path (iOS opens it straight into Calendar). */
export const ICS_FILENAME = 'sprig-christmas-party.ics'

/** Keyless Google Maps embed via search query. */
export const MAP_EMBED_URL = `https://maps.google.com/maps?q=${encodeURIComponent(VENUE_ADDRESS)}&z=15&output=embed`

/** Opens turn-by-turn directions from the visitor's location. */
export const DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(VENUE_ADDRESS)}`

const calendarDescription = `${EVENT.intro}\n\nDress code: ${EVENT.dressCode}\n\nMap: ${EVENT.venue.mapsUrl}`

export function eventIcs(now?: Date): string {
  return buildIcs(
    {
      uid: 'sprig-christmas-party-2026@sprig',
      title: EVENT.calendarTitle,
      description: calendarDescription,
      location: EVENT.venue.address,
      url: EVENT.venue.mapsUrl,
      start: EVENT.startsAt,
      end: EVENT.endsAt,
      timeZone: EVENT.timeZone,
    },
    now,
  )
}

/** Google Calendar "add event" link (no API key, opens in the user's calendar). */
export function googleCalendarUrl(): string {
  const toUtc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: EVENT.calendarTitle,
    dates: `${toUtc(EVENT.startsAt)}/${toUtc(EVENT.endsAt)}`,
    ctz: EVENT.timeZone,
    location: EVENT.venue.address,
    details: calendarDescription,
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
