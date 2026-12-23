import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { launchClay, clayAt, project, rayFromScreen, judgeShot } from '../src/trap.mjs'

const cam3 = JSON.parse(readFileSync(new URL('../assets/cams.json', import.meta.url)))['3']
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length] }
const sub = (a, b) => a.map((n, i) => n - b[i])
const norm = (a) => { const l = Math.hypot(...a); return a.map((n) => n / l) }

test('projection matches Blender world_to_camera_view', () => {
  // Blender 5.3에서 같은 카메라로 잰 값: (1.9, 13.7, 0.8) → (1120.97, 383.13)
  const p = project(cam3, [1.9, 13.7, 0.8])
  assert.ok(Math.abs(p.px - 1120.97) < 0.05 && Math.abs(p.py - 383.13) < 0.05)
})
test('point behind camera does not project', () => {
  assert.equal(project(cam3, [0, -5, 1.6]), null)
})
test('center clay stays within 10 degrees', () => {
  for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
    const c = launchClay({ dir: 'center', rand: seq(r, 0.5) })
    const { pos } = clayAt(c, 1)
    assert.ok(Math.abs(Math.atan2(pos[0], pos[1] - 15)) <= 10 * Math.PI / 180 + 1e-9)
  }
})
test('left clay goes left and right clay goes right', () => {
  assert.ok(clayAt(launchClay({ dir: 'left', rand: seq(0.5) }), 1).pos[0] < 0)
  assert.ok(clayAt(launchClay({ dir: 'right', rand: seq(0.5) }), 1).pos[0] > 0)
})
test('clay is 1.5 to 3.5m high about 10m past the trap house', () => {
  const c = launchClay({ dir: 'center', rand: seq(0.5) })
  let t = 0; while (clayAt(c, t).pos[1] < 25) t += 0.01
  const z = clayAt(c, t).pos[2]
  assert.ok(z > 1.5 && z < 3.5, `z=${z}`)
})
test('clay is dead by 4s', () => {
  const c = launchClay({ dir: 'center', rand: seq(0.5) })
  assert.equal(clayAt(c, 4.01).alive, false)
  assert.equal(clayAt(c, 0.5).alive, true)
})
test('rayFromScreen(0,0) passes through screen center pixel', () => {
  const ray = rayFromScreen(cam3, 0, 0)
  const p = project(cam3, ray.origin.map((o, i) => o + ray.dir[i] * 20))
  assert.ok(Math.abs(p.px - 960) < 1e-6 && Math.abs(p.py - 540) < 1e-6)
})
test('rayFromScreen(1,1) passes through top right corner', () => {
  const ray = rayFromScreen(cam3, 1, 1)
  const p = project(cam3, ray.origin.map((o, i) => o + ray.dir[i] * 20))
  assert.ok(Math.abs(p.px - 1920) < 1e-6 && Math.abs(p.py) < 1e-6)
})

// 30m 앞을 가로지르는 빠른 클레이
const crossing = { p0: [-10, 30, 3], v0: [30, 0, 0] }
const aimAt = (pt) => ({ origin: cam3.pos, dir: norm(sub(pt, cam3.pos)) })

test('aiming exactly at future position hits and is smoke', () => {
  const now = clayAt(crossing, 0.33).pos
  const d = Math.hypot(...sub(now, cam3.pos))
  const future = clayAt(crossing, 0.33 + d / 400).pos
  const r = judgeShot({ clay: crossing, tSec: 0.33, ray: aimAt(future) })
  assert.equal(r.hit, true); assert.equal(r.smoke, true); assert.equal(r.missM, 0)
})
test('without lead, aiming at current position of fast crossing clay misses at 30m', () => {
  const now = clayAt(crossing, 0.33).pos
  const r = judgeShot({ clay: crossing, tSec: 0.33, ray: aimAt(now) })
  assert.equal(r.hit, false); assert.ok(r.missM > 0.5)
})
test('lead off: aiming at current position hits', () => {
  const now = clayAt(crossing, 0.33).pos
  assert.equal(judgeShot({ clay: crossing, tSec: 0.33, ray: aimAt(now), lead: false }).hit, true)
})
test('bigger pattern scale forgives more', () => {
  const now = clayAt(crossing, 0.33).pos
  const off = aimAt([now[0], now[1], now[2] + 0.6])
  assert.equal(judgeShot({ clay: crossing, tSec: 0.33, ray: off, lead: false }).hit, false)
  assert.equal(judgeShot({ clay: crossing, tSec: 0.33, ray: off, lead: false, patternScale: 2 }).hit, true)
})
test('beyond 50m nothing hits', () => {
  const far = { p0: [0, 55, 3], v0: [0, 0.001, 0] }
  const r = judgeShot({ clay: far, tSec: 0.1, ray: aimAt(clayAt(far, 0.1).pos), lead: false })
  assert.equal(r.hit, false)
})
test('judgeShot reports pattern radius and distance for the on-screen ring', () => {
  const now = clayAt(crossing, 0.33).pos
  const r = judgeShot({ clay: crossing, tSec: 0.33, ray: aimAt(now), lead: false, patternScale: 1.5 })
  assert.ok(Math.abs(r.dist - Math.hypot(...sub(now, cam3.pos))) < 1e-9)
  assert.ok(Math.abs(r.patternR - 0.0125 * r.dist * 1.5) < 1e-9)
})

test('바람은 클레이를 옆으로 민다', () => {
  const r = () => 0.5
  const calm = clayAt(launchClay({ dir: 'center', rand: r }), 1.5).pos[0]
  const windy = clayAt(launchClay({ dir: 'center', rand: r, wind: 2 }), 1.5).pos[0]
  assert.ok(windy - calm > 1.5, `밀린 거리 ${windy - calm}`)
})
