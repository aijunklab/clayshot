import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitZero, applyZero, zeroTargets } from '../src/zero.mjs'

const geo = { widthM: 1.4, heightM: 1.4 / (16 / 9), distanceM: 3.5 }
const T = [{ yaw: 0, pitch: 0.05 }, { yaw: -0.15, pitch: 0.05 }, { yaw: 0.15, pitch: 0.05 }]

test('recovers a sensitivity and offset error from three clean shots', () => {
  // 학생 폰이 실제보다 0.8배로 읽히고, 영점이 오른쪽 아래로 틀어진 경우
  const samples = T.map((t) => ({ t, a: { yaw: (t.yaw - 0.03) / 0.8, pitch: t.pitch + 0.02 } }))
  const z = fitZero(samples, geo)
  assert.equal(z.ok, true)
  for (const s of samples) {
    const c = applyZero(z, s.a)
    assert.ok(Math.abs(c.yaw - s.t.yaw) < 1e-9 && Math.abs(c.pitch - s.t.pitch) < 1e-9)
  }
  assert.ok(z.groupCm < 0.5)
})

test('scattered shots are refused (redo the zeroing)', () => {
  const samples = T.map((t, i) => ({ t, a: { yaw: t.yaw + [0, 0.06, -0.06][i], pitch: t.pitch + [0.05, -0.05, 0][i] } }))
  const z = fitZero(samples, geo)
  assert.equal(z.ok, false)
  assert.ok(z.groupCm > 15, `group=${z.groupCm}`)
})

test('absurd sensitivity is refused', () => {
  const samples = T.map((t) => ({ t, a: { yaw: t.yaw * 4, pitch: t.pitch } }))
  assert.equal(fitZero(samples, geo).ok, false)
})

test('targets: trap house first, then left and right at the same height', () => {
  const ts = zeroTargets({ u: 0, v: 0.3 })
  assert.deepEqual(ts.map((p) => p.v), [0.3, 0.3, 0.3])
  assert.ok(ts[1].u < -0.4 && ts[2].u > 0.4 && ts[0].u === 0)
})
