import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shardPolys } from '../src/home-fx.mjs'

const area = (p) => Math.abs(p.reduce((a, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return a + x * v - u * y }, 0)) / 2
test('shardPolys: 빈틈 없이 원반을 덮는 15조각', () => {
  const ps = shardPolys(() => 0.5), total = ps.reduce((a, p) => a + area(p), 0)
  assert.equal(ps.length, 15)
  // 바깥 십각형 넓이와 같으면 겹치거나 빈 곳이 없다
  assert.ok(Math.abs(total - 5 * 1.25 ** 2 * Math.sin((2 * Math.PI) / 10)) < 1e-9)
})
