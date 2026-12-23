import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forwardFromOrientation, aimAngles, screenGeometry, anglesToScreen, clampToScreen, gunPose } from '../src/aim.mjs'

const r3 = (v) => v.map((n) => Math.round(n * 1000) / 1000 + 0)

test('flat phone pointing north gives forward north', () => {
  assert.deepEqual(r3(forwardFromOrientation(0, 0, 0)), [0, 1, 0])
})
test('phone tilted up 90 points up', () => {
  assert.ok(forwardFromOrientation(0, 90, 0)[2] > 0.999)
})
test('roll does not move the muzzle', () => {
  assert.deepEqual(r3(forwardFromOrientation(20, 10, 45)), r3(forwardFromOrientation(20, 10, 0)))
})
test('pointing at screen edge maps to u = 1', () => {
  const geo = screenGeometry({ widthM: 3, distanceM: 6 })
  const yaw = Math.atan(1.5 / 6)
  assert.ok(Math.abs(anglesToScreen({ yaw, pitch: 0 }, geo).u - 1) < 1e-9)
})
test('top edge uses 16:9 height', () => {
  const geo = screenGeometry({ widthM: 3.2, distanceM: 4 })
  const pitch = Math.atan(0.9 / 4)
  assert.ok(Math.abs(anglesToScreen({ yaw: 0, pitch }, geo).v - 1) < 1e-9)
})
test('clamps display but not ray', () => {
  const geo = screenGeometry({ widthM: 3, distanceM: 6 })
  const p = anglesToScreen({ yaw: 0.6, pitch: 0 }, geo)
  assert.equal(p.inside, false); assert.ok(p.u > 1)
  assert.equal(clampToScreen(p).u, 1)
})
test('aimAngles relative to center: 10 degrees right', () => {
  const c = forwardFromOrientation(0, 0, 0)
  const f = forwardFromOrientation(-10, 0, 0)
  assert.ok(Math.abs(aimAngles(f, c).yaw - 10 * Math.PI / 180) < 1e-6)
})
test('aimAngles wraps across north', () => {
  const c = forwardFromOrientation(355, 0, 0)
  const f = forwardFromOrientation(5, 0, 0)
  assert.ok(Math.abs(aimAngles(f, c).yaw + 10 * Math.PI / 180) < 1e-6)
})
test('aimAngles pitch up is positive', () => {
  const c = forwardFromOrientation(30, 5, 0)
  const f = forwardFromOrientation(30, 15, 0)
  assert.ok(Math.abs(aimAngles(f, c).pitch - 10 * Math.PI / 180) < 1e-6)
})
test('pitch past 90 degrees stays at the top edge instead of wrapping', () => {
  const geo = screenGeometry({ widthM: 1.4, distanceM: 3.5 })
  assert.ok(anglesToScreen({ yaw: 0, pitch: 95 * Math.PI / 180 }, geo).v > 1)
  assert.ok(anglesToScreen({ yaw: -100 * Math.PI / 180, pitch: 0 }, geo).u < -1)
})

import { createAimFilter } from '../src/aim.mjs'
test('aim filter calms hand tremor when holding still', () => {
  const f = createAimFilter()
  let maxOut = 0
  for (let i = 0; i < 120; i++) {
    const jitter = (i % 2 ? 1 : -1) * 0.01
    const o = f.feed({ yaw: jitter, pitch: 0 }, i * 33)
    if (i > 30) maxOut = Math.max(maxOut, Math.abs(o.yaw))
  }
  assert.ok(maxOut < 0.004, `max=${maxOut}`)
})
test('aim filter still follows a fast swing quickly', () => {
  const f = createAimFilter()
  f.feed({ yaw: 0, pitch: 0 }, 0)
  let o, t = 0
  for (let i = 1; i <= 8; i++) o = f.feed({ yaw: Math.min(0.5, i * 0.1), pitch: 0 }, (t = i * 33))
  assert.ok(o.yaw > 0.4, `yaw=${o.yaw} at ${t}ms`)
})

import { screenToAngles } from '../src/aim.mjs'
test('screenToAngles is the inverse of anglesToScreen', () => {
  const geo = screenGeometry({ widthM: 1.4, distanceM: 3.5 })
  const a = screenToAngles({ u: 0.3, v: 0.2 }, geo)
  const s = anglesToScreen(a, geo)
  assert.ok(Math.abs(s.u - 0.3) < 1e-9 && Math.abs(s.v - 0.2) < 1e-9)
})
test('gun barrel line always passes through the aim point', () => {
  for (const [px, py] of [[960, 540], [946, 365], [0, 300], [1920, 100], [1500, 580]]) {
    const { x, y, rot } = gunPose({ px, py })
    assert.ok(Math.abs(x + (y - py) * Math.tan(rot) - px) < 0.01, `${px},${py}`)
  }
})
test('gun never lies flat when aiming low in the corner', () => {
  assert.ok(Math.abs(gunPose({ px: 1920, py: 1080 }).rot) < 0.35)
})
