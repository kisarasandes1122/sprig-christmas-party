// Run: npm test  (also run under several TZ values; see package.json "test:tz")
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EVENT_END_MS, EVENT_START_MS, eventIcs } from '../config/event'
import { escapeText, foldLine } from './ics'
import { countdownParts, parseNowOverride, partyPhase } from './time'

const at = (s: string) => parseNowOverride(s)!

test('event instants are absolute (UTC 04:30 to 10:30)', () => {
  assert.equal(new Date(EVENT_START_MS).toISOString(), '2026-12-18T04:30:00.000Z')
  assert.equal(new Date(EVENT_END_MS).toISOString(), '2026-12-18T10:30:00.000Z')
})

test('?now without zone is Colombo local time', () => {
  assert.equal(at('2026-12-18T10:00'), EVENT_START_MS)
  assert.equal(at('2026-12-18T16:00:00'), EVENT_END_MS)
  assert.equal(at('2026-12-18'), Date.parse('2026-12-17T18:30:00Z'))
})

test('?now with explicit zones', () => {
  assert.equal(at('2026-12-18T04:30Z'), EVENT_START_MS)
  assert.equal(at('2026-12-18T10:00+05:30'), EVENT_START_MS)
  assert.equal(at('2026-12-18T10:00 05:30'), EVENT_START_MS) // "+" decoded as space
  assert.equal(at('2026-12-17T23:00-05:30'), EVENT_START_MS)
  assert.equal(at('2026-12-18T1000+0530'.replace('T1000', 'T10:00')), EVENT_START_MS)
})

test('?now rejects junk', () => {
  for (const v of ['', 'tomorrow', '2026-13-45', '2026-12-18T25:00', null, undefined]) {
    assert.equal(parseNowOverride(v), null, String(v))
  }
})

test('phases switch at 10:00 and 16:00 Colombo', () => {
  assert.equal(partyPhase(at('2026-12-18T09:59:59'), EVENT_START_MS, EVENT_END_MS), 'before')
  assert.equal(partyPhase(at('2026-12-18T10:00'), EVENT_START_MS, EVENT_END_MS), 'live')
  assert.equal(partyPhase(at('2026-12-18T11:00'), EVENT_START_MS, EVENT_END_MS), 'live')
  assert.equal(partyPhase(at('2026-12-18T15:59:59'), EVENT_START_MS, EVENT_END_MS), 'live')
  assert.equal(partyPhase(at('2026-12-18T16:00'), EVENT_START_MS, EVENT_END_MS), 'after')
})

test('countdown parts', () => {
  assert.deepEqual(countdownParts(at('2026-12-14T20:00'), EVENT_START_MS), { days: 3, hours: 14, minutes: 0, seconds: 0 })
  assert.deepEqual(countdownParts(at('2026-12-18T09:58:30'), EVENT_START_MS), { days: 0, hours: 0, minutes: 1, seconds: 30 })
  assert.deepEqual(countdownParts(EVENT_START_MS + 5000, EVENT_START_MS), { days: 0, hours: 0, minutes: 0, seconds: 0 })
})

test('ics: Colombo wall-clock times, CRLF, folded, escaped', () => {
  const ics = eventIcs(new Date('2026-12-14T00:00:00Z'))
  assert.match(ics, /\r\nDTSTART;TZID=Asia\/Colombo:20261218T100000\r\n/)
  assert.match(ics, /\r\nDTEND;TZID=Asia\/Colombo:20261218T160000\r\n/)
  assert.match(ics, /\r\nDTSTAMP:20261214T000000Z\r\n/)
  assert.match(ics, /\r\nSUMMARY:Sprig Christmas Party: Let's Get Groovy\r\n/)
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'))
  assert.ok(!/[^\r]\n/.test(ics), 'bare LF found')
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line)
  assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne')
  assert.equal(foldLine('x'.repeat(80)), `${'x'.repeat(75)}\r\n ${'x'.repeat(5)}`)
})
