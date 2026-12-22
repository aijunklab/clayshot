import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forwardFromOrientation, aimAngles, screenGeometry, anglesToScreen, clampToScreen } from '../src/aim.mjs'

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
