import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRange } from '../src/range.mjs'
import { clayAt, project } from '../src/trap.mjs'

const cam = JSON.parse(readFileSync(new URL('../assets/cams.json', import.meta.url)))['3']
function fakeCtx() {
  const calls = []
  const ctx = new Proxy({ calls }, {
    get: (o, k) => (k in o ? o[k] : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : (...a) => calls.push([k, ...a])),
    set: (o, k, v) => { o[k] = v; return true },
  })
  return ctx
}
const img = (name) => ({ name, width: 256, height: 256 })
const assets = { bg: img('bg'), clay: { low: img('low'), mid: img('mid'), high: img('high') }, shards: { ...img('shards'), ready: true } }
const toUV = (p) => ({ u: p.px / 960 - 1, v: 1 - p.py / 540 })
const half = () => 0.5

test('launch then tick draws the background and a clay sprite', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets)
  r.launch('center', half, 0)
  r.tick(300)
  const drawn = ctx.calls.filter((c) => c[0] === 'drawImage').map((c) => c[1].name)
  assert.equal(drawn[0], 'bg')
  assert.ok(drawn.some((n) => ['low', 'mid', 'high'].includes(n)))
})

test('fire with aim on the lead point hits', () => {
  const r = createRange(fakeCtx(), cam, assets, { lead: false })
  r.launch('center', half, 0)
  r.tick(500)
  r.setAim(toUV(project(cam, clayAt(r.clay(), 0.5).pos)))
  const res = r.fire()
  assert.equal(res.hit, true); assert.equal(res.final, true)
})

test('two misses end the clay as a miss', () => {
  const r = createRange(fakeCtx(), cam, assets)
  r.launch('center', half, 0)
  r.tick(400); r.setAim({ u: -0.9, v: -0.9 })
  assert.deepEqual([r.fire().final, r.fire().final], [false, true])
  assert.equal(r.fire(), null)
})

test('fire before any clay does nothing', () => {
  assert.equal(createRange(fakeCtx(), cam, assets).fire(), null)
})

test('clay that lands unshot resolves once as a miss', () => {
  const r = createRange(fakeCtx(), cam, assets)
  const done = []
  r.onResolve((x) => done.push(x))
  r.launch('center', half, 0)
  for (let t = 0; t <= 5000; t += 100) r.tick(t)
  assert.equal(done.length, 1); assert.equal(done[0].hit, false)
})

test('off-screen aim is judged by its real direction, display is clamped', () => {
  const r = createRange(fakeCtx(), cam, assets)
  r.setAim({ u: 1.6, v: 0 })
  assert.deepEqual(r.aimPx(), { px: 1920, py: 540 })
})

test('clay is drawn at least as big as the approved mockup (about 3% of width up close)', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets)
  r.launch('center', half, 0)
  r.tick(200)
  const clayDraw = ctx.calls.find((c) => c[0] === 'drawImage' && ['low', 'mid', 'high'].includes(c[1].name))
  assert.ok(clayDraw[4] >= 80, `size=${clayDraw[4]}`)
})

test('a hit leaves visible dust and shards on the next frames', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets, { lead: false })
  r.launch('center', half, 0)
  r.tick(500)
  const p = project(cam, clayAt(r.clay(), 0.5).pos)
  r.setAim({ u: p.px / 960 - 1 + 0.004, v: 1 - p.py / 540 })   // 정중앙은 피해서 조각도 나오게
  assert.equal(r.fire().hit, true)
  ctx.calls.length = 0
  r.tick(560)
  assert.ok(ctx.calls.filter((c) => c[0] === 'arc').length > 10, 'dust')
  assert.ok(ctx.calls.filter((c) => c[0] === 'drawImage' && c[1].name === 'shards').length >= 3, 'shards')
})

test('every effect is drawn at finite coordinates', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets, { lead: false })
  r.launch('center', half, 0)
  r.tick(500)
  const p = project(cam, clayAt(r.clay(), 0.5).pos)
  r.setAim({ u: p.px / 960 - 1, v: 1 - p.py / 540 })
  r.fire()
  ctx.calls.length = 0
  r.tick(530); r.tick(560)
  const arcs = ctx.calls.filter((c) => c[0] === 'arc')
  assert.ok(arcs.length > 0 && arcs.every((c) => c.slice(1, 4).every(Number.isFinite)))
})

test('a second launch while a clay is flying is ignored', () => {
  const r = createRange(fakeCtx(), cam, assets)
  r.launch('center', half, 0)
  r.tick(300); r.setAim({ u: -0.9, v: -0.9 }); r.fire()
  const first = r.clay()
  r.launch('left', half, 300)
  assert.equal(r.clay(), first)
  assert.equal(r.fire().final, true)   // 두 번째 발이 그대로 마지막 발
})

test('every shot leaves a pellet ring sized like the real pattern', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets, { lead: false, patternScale: 1 })
  r.launch('center', half, 0)
  r.tick(400); r.setAim({ u: -0.9, v: -0.9 })
  const shot = r.fire()
  ctx.calls.length = 0
  r.tick(450)
  const f = (cam.lensMm / cam.sensorMm) * 1920
  const want = (f * shot.patternR) / shot.dist
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && Math.abs(c[3] - want) < 1), `want ${want}`)
})

test('without lead, a ring touching the drawn clay counts as a hit (what you see is what you hit)', () => {
  const r = createRange(fakeCtx(), cam, assets, { lead: false, patternScale: 1, hitBox: 1 })
  r.launch('center', half, 0)
  r.tick(400)
  const p = project(cam, clayAt(r.clay(), r.simTime()).pos)
  // 그려진 클레이 가장자리 바로 안쪽을 겨눈다: 실제 크기 판정이면 빗나감
  const off = 0.45 * Math.max(50, (cam.lensMm / cam.sensorMm) * 1920 * 0.11 * 20 / p.depth) * 1.2
  r.setAim({ u: (p.px + off) / 960 - 1, v: 1 - p.py / 540 })
  assert.equal(r.fire().hit, true)
})

const distOf = (r) => Math.hypot(...clayAt(r.clay(), r.simTime()).pos.map((x, i) => x - cam.pos[i]))
const aimAtClay = (r) => { const p = project(cam, clayAt(r.clay(), r.simTime()).pos); r.setAim({ u: p.px / 960 - 1, v: 1 - p.py / 540 }) }

test('clay is gone once it flies past 50 m (out of shot range)', () => {
  const r = createRange(fakeCtx(), cam, assets, { lead: false })
  r.launch('center', half, 0)
  let t = 0
  while (r.flying() && t < 4000) { t += 50; r.tick(t) }
  assert.ok(t < 4000, 'resolved before the 4 s life')
  assert.ok(distOf(r) > 49 && distOf(r) < 53, `gone at ${distOf(r)} m`)
})

test('a normal hit throws more than a handful of shards', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets, { lead: false, hitBox: 1 })
  r.launch('center', half, 0); r.tick(400)
  const p = project(cam, clayAt(r.clay(), r.simTime()).pos)
  const R = Math.max(50, (cam.lensMm / cam.sensorMm) * 1920 * 0.11 * 20 / p.depth) * 0.6
  r.setAim({ u: (p.px + 0.5 * R) / 960 - 1, v: 1 - p.py / 540 })   // 한가운데는 스모크볼이라 조금 비껴 맞힌다
  const shot = r.fire()
  assert.deepEqual([shot.hit, shot.smoke], [true, false])
  ctx.calls.length = 0; r.tick(450)
  const pieces = ctx.calls.filter((c) => c[0] === 'drawImage' && c[1].name === 'shards').length
  assert.ok(pieces >= 8, `pieces=${pieces}`)
})

test('hold point sits just above the trap house front edge', () => {
  const r = createRange(fakeCtx(), cam, assets)
  const h = r.holdPoint()
  assert.ok(Math.abs(h.px - 960) < 1 && h.py > 340 && h.py < 372, `hold=${h.px},${h.py}`)
})
test('nearHold: aiming at the trap house yes, screen center no', () => {
  const r = createRange(fakeCtx(), cam, assets)
  const h = r.holdPoint()
  r.setAim({ u: h.u, v: h.v }); assert.equal(r.nearHold(), true)
  r.setAim({ u: 0, v: 0 }); assert.equal(r.nearHold(), false)
})
test('launch kicks up dust from the trap house roof', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets)
  r.launch('center', half, 0); ctx.calls.length = 0; r.tick(16)
  const roof = project(cam, [0, 15, 0.9])
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && Math.abs(c[1] - roof.px) < 60 && Math.abs(c[2] - roof.py) < 30 && c[3] > 4), 'dust near roof')
})

test('zero view hides the crosshair and shows target and impacts', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets)
  r.setZeroView({ targets: [{ px: 300, py: 300 }, { px: 500, py: 300 }], current: 1, marks: [{ px: 520, py: 310 }] })
  ctx.calls.length = 0; r.tick(16)
  assert.ok(!ctx.calls.some((c) => c[0] === 'arc' && c[3] === r.reticleRadius()), 'no crosshair ring')
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && c[1] === 500 && c[2] === 300), 'target')
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && c[1] === 300 && c[2] === 300), 'already shot target stays for comparison')
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && c[1] === 520 && c[2] === 310), 'impact')
  r.setZeroView(null); ctx.calls.length = 0; r.tick(32)
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && c[3] === r.reticleRadius()), 'crosshair back')
})

test('hitBox 0 judges by the real clay size even without lead', () => {
  const r = createRange(fakeCtx(), cam, assets, { lead: false, patternScale: 1, hitBox: 0 })
  r.launch('center', half, 0); r.tick(400)
  const p = project(cam, clayAt(r.clay(), r.simTime()).pos)
  const off = 0.45 * Math.max(50, (cam.lensMm / cam.sensorMm) * 1920 * 0.11 * 20 / p.depth) * 1.2
  r.setAim({ u: (p.px + off) / 960 - 1, v: 1 - p.py / 540 })
  assert.equal(r.fire().hit, false)
})

test('조준 원은 산탄 범위만큼: 쉬울수록 크고 너무 작아지지 않는다', () => {
  const r = createRange(fakeCtx(), cam, assets, { patternScale: 1 })
  const one = r.reticleRadius()
  r.setOptions({ patternScale: 1.8 })
  assert.ok(r.reticleRadius() > one)
  r.setOptions({ patternScale: 0.01 })
  assert.equal(r.reticleRadius(), 28)
})

test('사수가 없을 땐 조준 표시를 숨긴다', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets)
  r.setShowAim(false); ctx.calls.length = 0; r.tick(16)
  assert.ok(!ctx.calls.some((c) => c[0] === 'arc' && c[3] === r.reticleRadius()))
  r.setShowAim(true); ctx.calls.length = 0; r.tick(32)
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && c[3] === r.reticleRadius()))
})

// 폰 값은 1초 30~60번, 고르지 않게 온다. 큰 화면은 매 장면 그 사이를 이어 그려 조준 원이 계단처럼 튀지 않게
test('steerAim은 새 값으로 바로 뛰지 않고 몇 장면에 걸쳐 따라간다', () => {
  const r = createRange(fakeCtx(), cam, assets)
  r.setAim({ u: 0, v: 0 })
  r.tick(0)
  r.steerAim({ u: 0.5, v: 0 })
  r.tick(16)
  const mid = r.aimPx().px
  assert.ok(mid > 960 && mid < 960 + 480 * 0.8, `한 장면 뒤엔 중간쯤: ${mid}`)
  for (let t = 32; t <= 400; t += 16) r.tick(t)
  assert.ok(Math.abs(r.aimPx().px - 1440) < 2, '0.4초 안에 따라붙는다')
})

test('abort는 날던 클레이를 판정 없이 치운다', () => {
  const r = createRange(fakeCtx(), cam, assets)
  let called = 0
  r.onResolve(() => called++)
  r.launch('center', half, 0); r.tick(0); r.tick(100)
  assert.equal(r.flying(), true)
  r.abort()
  assert.equal(r.flying(), false)
  for (let t = 200; t < 6000; t += 100) r.tick(t)
  assert.equal(called, 0)
})

test('빗나가면 클레이 기준 어느 쪽으로 지나갔는지 알려 준다', () => {
  const shoot = (dir, dt, dy = 0) => {
    const r = createRange(fakeCtx(), cam, assets, { lead: false, hitBox: 0, patternScale: 0.5 })
    r.launch(dir, half, 0); r.tick(0); r.tick(600)
    const p = project(cam, clayAt(r.clay(), 0.6 + dt).pos)
    r.setAim(toUV({ px: p.px, py: p.py + dy }))
    return r.fire().miss
  }
  // 옆으로 날아가는 클레이: 지나온 자리를 쏘면 뒤(리드 부족), 갈 자리를 너무 앞서 쏘면 앞
  assert.equal(shoot('right', -0.25), 'behind')
  assert.equal(shoot('right', 0.25), 'ahead')
  // 가운데 클레이: 꼭대기보다 위를 쏘면 위, 떠오르는 클레이 아래를 쏘면 지나온 자리라 뒤
  assert.equal(shoot('center', 0, -60), 'high')
  assert.equal(shoot('center', 0, 60), 'behind')
  const r = createRange(fakeCtx(), cam, assets, { lead: false })
  r.launch('center', half, 0); r.tick(0); r.tick(500)
  r.setAim(toUV(project(cam, clayAt(r.clay(), 0.5).pos)))
  assert.equal(r.fire().miss, undefined)   // 맞히면 없음
})

test('1대1: 조준점 둘, 각자 1발, 먼저 맞힌 사람이 이긴다', () => {
  const r = createRange(fakeCtx(), cam, assets, { lead: false })
  const got = []; r.onResolve((x) => got.push(x))
  r.setShooters(2, 1)
  r.launch('center', half, 0); r.tick(0); r.tick(500)
  const on = toUV(project(cam, clayAt(r.clay(), 0.5).pos))
  r.setAim({ u: on.u + 0.5, v: on.v }, 1)   // 1번은 빗겨 겨눔
  r.setAim(on, 0)
  assert.equal(r.fire(1).hit, false)
  assert.equal(r.fire(1), null)              // 1발뿐
  assert.equal(r.fire(0).hit, true)
  r.tick(800)                                // 동시 명중을 기다리는 틈이 지나면 판정
  assert.deepEqual(got.map((x) => x.by), [[0]])
})

test('1대1: 0.2초 안에 둘 다 맞히면 무승부, 둘 다 빗나가면 아무도 없음', () => {
  const tie = createRange(fakeCtx(), cam, assets, { lead: false })
  const got = []; tie.onResolve((x) => got.push(x))
  tie.setShooters(2, 1)
  tie.launch('center', half, 0); tie.tick(0); tie.tick(500)
  const on = toUV(project(cam, clayAt(tie.clay(), 0.5).pos))
  tie.setAim(on, 0); tie.setAim(on, 1)
  tie.fire(0); tie.tick(600); tie.fire(1); tie.tick(900)
  assert.deepEqual(got.at(-1).by, [0, 1])
  const miss = createRange(fakeCtx(), cam, assets, { lead: false })
  const g2 = []; miss.onResolve((x) => g2.push(x))
  miss.setShooters(2, 1)
  miss.launch('center', half, 0); miss.tick(0); miss.tick(500)
  miss.setAim({ u: 0.9, v: 0.9 }, 0); miss.setAim({ u: -0.9, v: 0.9 }, 1)
  miss.fire(0); miss.fire(1)
  assert.deepEqual(g2.at(-1).by, [])
})

test('바람: 설정에 있을 때만 불고 세기는 60~100%', () => {
  const r = createRange(fakeCtx(), cam, assets)
  r.setOptions({ wind: 2 }); const w = Math.abs(r.wind())
  assert.ok(w >= 1.2 && w <= 2, `${w}`)
  r.setOptions({ speed: 30 }); assert.equal(r.wind(), 0)
})

test('총구 연기는 클레이보다 뒤에 그려지고 끝나면 사라진다', () => {
  const ctx = fakeCtx(), r = createRange(ctx, cam, { ...assets, blast: () => img('blast') })
  r.launch('center', half, 0); r.blast(900, 700)
  r.tick(300)
  const names = ctx.calls.filter((c) => c[0] === 'drawImage').map((c) => c[1].name)
  assert.ok(names.indexOf('blast') > 0 && names.indexOf('blast') < names.findIndex((n) => ['low', 'mid', 'high'].includes(n)))
  r.tick(2000); ctx.calls.length = 0; r.tick(2016)
  assert.ok(!ctx.calls.some((c) => c[0] === 'drawImage' && c[1].name === 'blast'))
})

test('쏘기 전 영점은 조준점을 보여 준다', () => {
  const ctx = fakeCtx()
  const r = createRange(ctx, cam, assets)
  r.setShowAim(false)
  r.setZeroView({ targets: [{ px: 300, py: 300 }], current: 0, marks: [], aim: true })
  r.tick(16)
  assert.ok(ctx.calls.some((c) => c[0] === 'arc' && c[3] === r.reticleRadius()))
})
test('pace는 클레이 시간을 늦춘다', () => {
  const t = (pace) => { const r = createRange(fakeCtx(), cam, assets, { pace }); r.launch('center', half, 0); r.tick(50); return r.simTime() }
  assert.ok(t(1) > 0 && Math.abs(t(0.5) - t(1) / 2) < 1e-9)
})

test('sideOff: 좌우만 크게 벗어났을 때만', () => {
  const r = createRange(fakeCtx(), cam, assets), h = r.holdPoint()
  const at = (du, dv) => { r.setAim({ u: h.u + du, v: h.v + dv }); return r.sideOff() }
  assert.deepEqual([at(0, 0), at(-0.8, 0), at(-0.8, -1.2)], [false, true, false])
})
