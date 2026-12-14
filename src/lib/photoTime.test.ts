import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatPhotoTime } from './photoTime'

const NOW = new Date('2026-12-18T08:00:00Z') // 1:30 pm on party day in Colombo

test('party-day photos show just the Colombo time', () => {
  assert.equal(formatPhotoTime('2026-12-18T09:11:00Z', NOW), '2:41 pm')
  assert.equal(formatPhotoTime('2026-12-18T04:30:00Z', NOW), '10:00 am')
  assert.equal(formatPhotoTime('2026-12-18T06:30:00Z', NOW), '12:00 pm') // noon
  assert.equal(formatPhotoTime('2026-12-17T18:35:00Z', NOW), '12:05 am') // just after midnight, same Colombo day
})

test('other days get the date as well', () => {
  assert.equal(formatPhotoTime('2026-12-17T18:29:00Z', NOW), '17 Dec, 11:59 pm') // 1 minute before Colombo midnight
  assert.equal(formatPhotoTime('2026-12-19T03:15:00Z', NOW), '19 Dec, 8:45 am')
})

test('matches Intl (Asia/Colombo, en-GB) across a year', () => {
  const time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Colombo' })
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Colombo' })
  const intl = (d: Date, now: Date) => (day.format(d) === day.format(now) ? time.format(d) : `${day.format(d)}, ${time.format(d)}`)
  let checked = 0
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 7 * 3_600_000 + 13 * 60_000) {
    const d = new Date(t)
    const now = new Date(t + ((t / 60_000) % 3 === 0 ? 0 : 20 * 3_600_000))
    const expected = intl(d, now)
    if (expected.includes('Sep')) continue // ICU versions differ on "Sep" vs "Sept"
    assert.equal(formatPhotoTime(d.toISOString(), now), expected, d.toISOString())
    checked++
  }
  assert.ok(checked > 1000)
})
