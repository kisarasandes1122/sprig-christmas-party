/**
 * Photo timestamps in party time (Asia/Colombo). Sri Lanka is a fixed UTC+5:30
 * with no daylight saving, so this is plain arithmetic. It's deliberately not
 * Intl.DateTimeFormat: building the first formatter costs ~200 ms on a slow
 * phone, right when the photo wall is trying to show its first photos.
 */
const COLOMBO_OFFSET_MS = (5 * 60 + 30) * 60_000
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function colombo(d: Date) {
  const t = new Date(d.getTime() + COLOMBO_OFFSET_MS)
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), day: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes() }
}

/** "2:41 pm", or "17 Dec, 2:41 pm" when it wasn't today (party time zone). */
export function formatPhotoTime(iso: string, now = new Date()): string {
  const p = colombo(new Date(iso))
  const n = colombo(now)
  const time = `${p.h % 12 || 12}:${String(p.mi).padStart(2, '0')} ${p.h < 12 ? 'am' : 'pm'}`
  const sameDay = p.y === n.y && p.mo === n.mo && p.day === n.day
  return sameDay ? time : `${p.day} ${MONTHS[p.mo]}, ${time}`
}
