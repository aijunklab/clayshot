import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forwardFromOrientation as fwd } from '../src/aim.mjs'
import { createGesture } from '../src/gesture.mjs'

const center = fwd(0, 0, 0)
const run = (g, frames) => frames.map(([a, b], i) => g.feed(fwd(a, b, 0), center, i * 16))

test('raise then mount then hold still gives ready once', () => {
  const g = createGesture()
  const out = run(g, [...Array(5).fill([0, 80]), ...Array(30).fill([0, 1])])
  assert.equal(out.filter((s) => s === 'ready').length, 1)
  assert.equal(out.at(-1), 'mounted')
})
test('ready comes after about 300ms of stillness, not before', () => {
  const g = createGesture()
  const out = run(g, [...Array(5).fill([0, 80]), ...Array(30).fill([0, 1])])
  const firstMounted = out.indexOf('mounted'), readyAt = out.indexOf('ready')
  assert.ok((readyAt - firstMounted) * 16 >= 300)
})
test('mount without raising never readies', () => {
  const g = createGesture()
  const out = run(g, Array(60).fill([0, 1]))
  assert.ok(out.every((s) => s === 'idle'))
})
test('shaky aim does not ready', () => {
  const g = createGesture()
  const shake = Array.from({ length: 60 }, (_, i) => [i % 2 ? 3 : -3, 1])
  const out = run(g, [...Array(5).fill([0, 80]), ...shake])
  assert.ok(!out.includes('ready'))
  assert.equal(out.at(-1), 'mounted')
})
test('reset allows a second ready', () => {
  const g = createGesture()
  run(g, [...Array(5).fill([0, 80]), ...Array(30).fill([0, 1])])
  g.reset()
  const out = run(g, [...Array(5).fill([0, 80]), ...Array(30).fill([0, 1])])
  assert.ok(out.includes('ready'))
})
