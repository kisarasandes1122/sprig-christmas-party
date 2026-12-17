import assert from 'node:assert/strict'
import { test } from 'node:test'
import { easeOutCubic, landingRotation, norm, sliceDeg, sliceUnderPointer, wheelLabel } from './wheel'

test('slice under pointer at rest and after whole turns', () => {
  assert.equal(sliceUnderPointer(0, 5), 0)
  assert.equal(sliceUnderPointer(720, 5), 0)
  // Turning the wheel back by one slice brings slice 1 to the top.
  assert.equal(sliceUnderPointer(-72, 5), 1)
  assert.equal(sliceUnderPointer(360 - 72, 5), 1)
  assert.equal(sliceUnderPointer(360 - 144, 5), 2)
})

test('landingRotation always lands on the requested slice (10,000 random cases)', () => {
  for (let i = 0; i < 10_000; i++) {
    const n = 5
    const index = Math.floor(Math.random() * n)
    const current = (Math.random() - 0.5) * 100_000
    const offset = Math.random() * 2 - 1
    const spins = 4 + Math.floor(Math.random() * 3)
    const end = landingRotation(current, index, n, offset, spins)
    assert.equal(sliceUnderPointer(end, n), index, `index ${index} from ${current}`)
    // Always turns forwards, by at least the requested whole spins, less than one extra.
    assert.ok(end - current >= spins * 360 && end - current < (spins + 1) * 360)
    // Stops inside the slice, clear of the edges.
    const within = norm(-end) - index * sliceDeg(n)
    const d = Math.abs(((within + 540) % 360) - 180)
    assert.ok(d <= 36 - 6 + 1e-9, `stopped ${d} deg from centre`)
  }
})

test('random offsets do not all stop at the centre', () => {
  const stops = new Set<number>()
  for (let i = 0; i < 50; i++) stops.add(Math.round(norm(-landingRotation(0, 2, 5, Math.random() * 2 - 1, 5))))
  assert.ok(stops.size > 10)
})

test('ease-out cubic', () => {
  assert.equal(easeOutCubic(0), 0)
  assert.equal(easeOutCubic(1), 1)
  assert.ok(easeOutCubic(0.5) > 0.8)
})

test('wheelLabel keeps short names on one line at full size', () => {
  assert.deepEqual(wheelLabel('Disco'), { lines: ['Disco'], size: 17 })
})

test('wheelLabel splits long names at the most even word break and shrinks them', () => {
  const l = wheelLabel('The Boogie Wonderland Crew')
  assert.deepEqual(l.lines, ['The Boogie', 'Wonderland Crew'])
  assert.ok(l.size < 17 && l.size >= 6.5)
})

test('wheelLabel never goes below the readable minimum', () => {
  assert.equal(wheelLabel('x'.repeat(40)).size, 6.5)
})
