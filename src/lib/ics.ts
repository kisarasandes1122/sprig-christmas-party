/**
 * Minimal RFC 5545 calendar file for a single event. Times are written with
 * TZID=Asia/Colombo plus a VTIMEZONE block (Sri Lanka has no DST, so it's a
 * fixed +05:30). Works with Google Calendar, Apple Calendar and Outlook.
 */

export type IcsEvent = {
  uid: string
  title: string
  description: string
  location: string
  url?: string
  /** ISO strings with an explicit offset, e.g. 2026-12-18T10:00:00+05:30 */
  start: string
  end: string
  timeZone: 'Asia/Colombo'
}

const CRLF = '\r\n'

/** Escape TEXT values: backslash, semicolon, comma, newlines. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Fold lines longer than 75 octets (UTF-8), continuing with a single space. */
export function foldLine(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // continuation lines start with a space
    if (bytes + b > limit) {
      out.push(current)
      current = ''
      bytes = 0
    }
    current += ch
    bytes += b
  }
  out.push(current)
  return out.join(`${CRLF} `)
}

/** Wall-clock time at +05:30 as YYYYMMDDTHHMMSS (no Z). */
function colomboLocal(iso: string): string {
  const shifted = new Date(Date.parse(iso) + 330 * 60_000) // UTC -> UTC+5:30 wall clock
  return shifted.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, '')
}

function utcStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

export function buildIcs(ev: IcsEvent, now: Date = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sprig//Christmas Party 2026//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE',
    `TZID:${ev.timeZone}`,
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0530',
    'TZOFFSETTO:+0530',
    'TZNAME:+0530',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:${ev.uid}`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;TZID=${ev.timeZone}:${colomboLocal(ev.start)}`,
    `DTEND;TZID=${ev.timeZone}:${colomboLocal(ev.end)}`,
    `SUMMARY:${escapeText(ev.title)}`,
    `DESCRIPTION:${escapeText(ev.description)}`,
    `LOCATION:${escapeText(ev.location)}`,
    ...(ev.url ? [`URL:${ev.url}`] : []),
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(ev.title)}`,
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(foldLine).join(CRLF) + CRLF
}

/** Trigger a download of the .ics file in the browser. */
export function downloadIcs(filename: string, ics: string): void {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
