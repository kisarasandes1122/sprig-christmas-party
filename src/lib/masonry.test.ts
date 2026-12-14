import assert from 'node:assert/strict'
import { test } from 'node:test'
import { columnsFor, emptyLayout, place, relayout, remove } from './masonry'

const p = (id: string, aspect = 1) => ({ id, aspect })

test('fills the shortest column, leftmost on ties', () => {
  const l = place(emptyLayout(2), [p('a'), p('b'), p('c', 2)], 'bottom')
  assert.deepEqual(l.columns, [['a', 'c'], ['b']])
  const l2 = place(l, [p('d')], 'bottom')
  assert.deepEqual(l2.columns, [['a', 'c'], ['b', 'd']])
})

test('tall portraits push the next photo to the other column', () => {
  const l = place(emptyLayout(2), [p('tall', 0.5), p('x'), p('y'), p('z')], 'bottom')
  assert.deepEqual(l.columns, [['tall', 'z'], ['x', 'y']])
})

test('new arrivals go on top, newest topmost, and old tiles stay put', () => {
  const before = place(emptyLayout(3), [p('3'), p('2'), p('1')], 'bottom')
  const after = place(before, [p('5'), p('4')], 'top')
  for (const id of ['1', '2', '3']) assert.equal(after.colOf[id], before.colOf[id])
  const top = after.columns.map((c) => c[0])
  assert.ok(top.includes('5') && top.includes('4'))
  // 4 is placed first (older), then 5 (newer) into the next shortest column.
  assert.equal(after.columns[after.colOf['5']][0], '5')
})

test('placing the same id twice is a no-op', () => {
  const l = place(emptyLayout(2), [p('a')], 'bottom')
  assert.equal(place(l, [p('a')], 'top'), l)
})

test('remove takes the tile out and frees its height', () => {
  const l = place(emptyLayout(2), [p('a'), p('b'), p('c')], 'bottom')
  const r = remove(l, 'a', 1)
  assert.deepEqual(r.columns, [['c'], ['b']])
  assert.ok(Math.abs(r.heights[0] - r.heights[1]) < 1e-9)
  assert.equal(r.colOf['a'], undefined)
  assert.equal(remove(r, 'nope', 1), r)
})

test('relayout keeps feed order within columns', () => {
  const items = Array.from({ length: 12 }, (_, i) => p(String(i), [1, 0.75, 1.33][i % 3]))
  const l = relayout(3, items)
  assert.equal(Object.keys(l.colOf).length, 12)
  for (const col of l.columns) {
    const idx = col.map(Number)
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b))
  }
})

test('column count by width', () => {
  assert.equal(columnsFor(360), 2)
  assert.equal(columnsFor(700), 3)
  assert.equal(columnsFor(1000), 4)
  assert.equal(columnsFor(1600), 5)
})
