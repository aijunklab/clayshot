import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SHARDS, shatter, stepShard, tumbleStep } from '../src/shards.mjs'

test('shatter: 큰 조각은 붙어 있던 자리에서 시작해 바깥으로 흩어진다', () => {
  const ps = shatter({ x: 100, y: 200, R: 50, chips: 6, drift: 0 }).slice(0, 8)
  ps.forEach((p, i) => { assert.ok(Math.abs(p.x - (100 + SHARDS[i][1] * 50)) < 1e-9 && p.turn === 0) })
  const d0 = ps.map((p) => Math.hypot(p.x - 100, p.y - 200)); ps.forEach((p) => stepShard(p, 0.05))
  assert.ok(ps.every((p, i) => Math.hypot(p.x - 100, p.y - 200) > d0[i]))
})
test('shatter: 가루가 된 명중은 잔 조각만, 조각은 결국 사라진다', () => {
  const ps = shatter({ x: 0, y: 0, R: 50, chips: 10, big: false })
  assert.equal(ps.length, 10)
  assert.ok(ps.every((p) => !stepShard(p, 2)))
})
test('tumbleStep: 거꾸로 돌아도 0~23칸 안', () => {
  assert.equal(tumbleStep(0), 0); assert.equal(tumbleStep(1.5), 12); assert.equal(tumbleStep(-0.01), 23)
})
