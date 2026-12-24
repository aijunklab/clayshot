// 큰 화면 사격장: 렌더 배경 위에 클레이·조준점·깨짐 효과를 그린다. 캔버스 좌표는 렌더 해상도(1920×1080) 그대로
import { clayAt, project, rayFromScreen, judgeShot, launchClay } from './trap.mjs'
import { clampToScreen } from './aim.mjs'
import { BLAST_MS } from './blast.mjs'
import { shatter, stepShard, drawShard } from './shards.mjs'

const CLAY_D = 0.11
const SHOW_SCALE = 20         // 실제 크기의 20배: 시험판에서 두 번 "훨씬 더 키우자"는 교사 피드백
const MAX_SHOT_M = 50
// 홀드 포인트: 실제 트랩 사수가 총을 대고 콜하는 자리 = 트랩하우스 앞 가장자리 바로 위
const HOLD_AT = [0, 14, 1.05]
const ROOF = [0, 15, 0.9]   // trap.mjs의 발사 위치
const HOLD_PX = 130
const MIN_PX = 50             // 멀어져도 이보다 작게 그리면 뒷줄에서 찾을 수 없다
const SLOWMO = { ms: 200, rate: 0.25 }
const HIT_STOP_MS = 100       // 명중 순간 잠깐 멈췄다 터진다: 맞은 맛
const BLAST_PX = 560          // 총구 불꽃·연기 그림의 너비
const AIM_TAU = 0.03   // 조준 원이 폰 값을 따라가는 시간(초): 짧을수록 빠르지만 덜 부드럽다

export function createRange(ctx, cam, assets, opts = {}) {
  const [W, H] = cam.resolution
  const f = (cam.lensMm / cam.sensorMm) * W
  let options = { lead: true, patternScale: 1, speed: 30, hitBox: 0, pace: 1, ...opts }
  let clay = null, simT = 0, lastMs = null, shots = 0, resolved = true, slowUntil = 0, stopUntil = 0
  let bgImg = assets.bg, layer = null, windNow = 0   // 날씨로 보정한 배경, 분위기 층(sky.mjs), 이번 클레이 바람
  // 조준점마다 aim(그리기·판정용, 매 장면 target을 따라감)과 target(폰이 마지막으로 보낸 값). 1대1이면 둘
  let aims = [{ aim: { u: 0, v: 0 }, target: null }]
  let shotsEach = 2, used = [0], duelHit = null   // duelHit: 1대1에서 먼저 맞힌 순간. 0.2초 안에 상대도 맞히면 무승부
  const TIE_MS = 200, DUEL_COLORS = ['#2f6bff', '#ff3b5c']
  let showAim = true
  let particles = [], blasts = []
  const resolveCbs = []

  const resolve = (r) => { resolved = true; resolveCbs.forEach((cb) => cb(r)) }

  function burst(px, py, sizePx, smoke) {
    const n = smoke ? 140 : 90
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (smoke ? 60 : 50) + Math.random() * (smoke ? 220 : 200)
      particles.push({ kind: 'dust', x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, r: 1 + Math.random() * sizePx * 0.03, life: 0.9 + Math.random() * 0.8, age: 0 })
    }
    // 터지는 순간의 섬광과 뭉게뭉게 퍼지는 가루 구름: 점만 흩어지면 맞은 맛이 안 난다
    particles.push({ kind: 'flash', x: px, y: py, vx: 0, vy: 0, r: sizePx * (smoke ? 1.8 : 1.5), life: 0.15, age: 0 })
    // 퍼져 나가는 충격파 고리: '펑'이 눈에 보이게
    particles.push({ kind: 'wave', x: px, y: py, vx: 0, vy: 0, r: sizePx * 0.5, grow: sizePx * (smoke ? 3.5 : 2.6), life: 0.35, age: 0 })
    particles.push({ kind: 'cloud', x: px, y: py, vx: 0, vy: 0, w: sizePx * (smoke ? 5 : 3.4), life: BLAST_MS / 1000, age: 0 })
    // 정중앙에 맞으면 가루가 되고(잔 조각만), 아니면 큰 조각으로 깨진다
    for (const p of shatter({ x: px, y: py, R: sizePx / 2, chips: smoke ? 30 : 16, big: !smoke, drift: 0 })) particles.push({ kind: 'shard', ...p })
  }

  function spriteFor(pos) {
    const el = Math.atan2(pos[2] - cam.pos[2], Math.hypot(pos[0] - cam.pos[0], pos[1] - cam.pos[1]))
    return el > 0.07 ? assets.clay.low : el < -0.07 ? assets.clay.high : assets.clay.mid
  }

  const drawnSize = (p) => Math.max(MIN_PX, (f * CLAY_D * SHOW_SCALE) / p.depth) * 1.2

  let zeroView = null   // { targets: [{px,py}], current: 표적 번호(다 쐈으면 -1), marks: [{px,py}] }
  const hp = project(cam, HOLD_AT)
  const hold = { px: hp.px, py: hp.py, u: hp.px / (W / 2) - 1, v: 1 - hp.py / (H / 2) }

  function draw() {
    ctx.clearRect(0, 0, W, H)
    ctx.drawImage(bgImg, 0, 0, W, H)
    layer?.(ctx, lastMs ?? 0, windNow)
    // 총구 불꽃과 연기: 클레이보다 먼저 그려서 절대 클레이를 가리지 않는다. 연기는 바람 부는 쪽으로 흐른다
    for (const b of blasts) {
      const img = assets.blast?.(b.age * 1000)
      if (!img) continue
      ctx.globalAlpha = b.age < 0.128 ? 1 : b.alpha
      ctx.drawImage(img, b.x - BLAST_PX / 2 + windNow * 90 * b.age, b.y - BLAST_PX * 0.75 * 0.66, BLAST_PX, BLAST_PX * 0.75)
      ctx.globalAlpha = 1
    }
    if (clay && !resolved && !duelHit) {
      const { pos, alive } = clayAt(clay, simT)
      const p = alive && project(cam, pos)
      if (p) {
        const size = drawnSize(p)
        ctx.save()
        // 35m부터 흐려진다: 산탄이 성겨지기 시작하는 거리. 흐려지면 곧 사라진다는 신호
        ctx.globalAlpha = Math.max(0.25, Math.min(1, 1 - (p.depth - 35) / 15 * 0.75))
        ctx.filter = 'drop-shadow(0 0 2px rgba(255,255,255,.95)) drop-shadow(0 0 6px rgba(255,255,255,.55))'
        ctx.drawImage(spriteFor(pos), p.px - size / 2, p.py - size / 2, size, size)
        ctx.restore()
      }
    }
    if (zeroView) {
      // 영점 표적: 흰 판에 주황 동심원. 쏜 표적도 흐리게 남겨 탄착과 비교하게 한다
      zeroView.targets.forEach((t, i) => {
        ctx.globalAlpha = i === zeroView.current ? 1 : 0.45
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(t.px, t.py, 46, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = '#f26a1b'; ctx.lineWidth = 5
        for (const rr of [36, 22]) { ctx.beginPath(); ctx.arc(t.px, t.py, rr, 0, Math.PI * 2); ctx.stroke() }
        ctx.fillStyle = '#f26a1b'; ctx.beginPath(); ctx.arc(t.px, t.py, 8, 0, Math.PI * 2); ctx.fill()
      })
      ctx.globalAlpha = 1
      if (zeroView.guide) {
        ctx.save(); ctx.font = "700 34px Pretendard, 'Malgun Gothic', sans-serif"; ctx.textAlign = 'center'
        const m = ctx.measureText(zeroView.guide), w = m.width + 64
        ctx.fillStyle = 'rgba(20,20,20,.82)'; ctx.fillRect(W / 2 - w / 2, 178, w, 64)
        ctx.fillStyle = '#fff'; ctx.fillText(zeroView.guide, W / 2, 210 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); ctx.restore()
      }
      for (const m of zeroView.marks) {
        ctx.fillStyle = '#111'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3
        ctx.beginPath(); ctx.arc(m.px, m.py, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      }
    } else if (!clay || resolved) {
      // 기다리는 동안 총을 댈 자리를 살짝 표시
      ctx.globalAlpha = 0.75; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(hold.px - 40, hold.py + 6); ctx.lineTo(hold.px - 40, hold.py); ctx.lineTo(hold.px + 40, hold.py); ctx.lineTo(hold.px + 40, hold.py + 6); ctx.stroke()
      ctx.globalAlpha = 1
    }
    for (const q of particles) {
      const fade = Math.max(0, 1 - q.age / q.life)
      if (q.kind === 'wave') {
        ctx.globalAlpha = fade; ctx.strokeStyle = '#fff'; ctx.lineWidth = 6 * fade + 1
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r + q.grow * Math.sqrt(q.age / q.life), 0, Math.PI * 2); ctx.stroke()
      } else if (q.kind === 'mark') {
        // 내가 쏜 곳(원) → 그때 클레이(화살표): 빗나간 방향을 말보다 먼저 보여 준다
        const dx = q.cx - q.x, dy = q.cy - q.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, R = 34
        ctx.globalAlpha = Math.min(1, fade * 2); ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = 4
        ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, Math.PI * 2); ctx.stroke()
        ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, Math.PI * 2); ctx.fill()
        if (L > R + 30) {
          const ex = q.cx - ux * 22, ey = q.cy - uy * 22
          ctx.beginPath(); ctx.moveTo(q.x + ux * R, q.y + uy * R); ctx.lineTo(ex, ey); ctx.stroke()
          ctx.beginPath(); ctx.moveTo(ex + ux * 14, ey + uy * 14); ctx.lineTo(ex - uy * 9, ey + ux * 9); ctx.lineTo(ex + uy * 9, ey - ux * 9); ctx.fill()
        }
      } else if (q.kind === 'ring') {
        ctx.globalAlpha = fade; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash?.([6, 6])
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash?.([])
      } else if (q.kind === 'flash') {
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r)
        g.addColorStop(0, `rgba(255,255,240,${fade})`); g.addColorStop(0.5, `rgba(255,170,90,${fade * 0.7})`); g.addColorStop(1, 'rgba(255,150,60,0)')
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill()
      } else if (q.kind === 'puff') {
        const rr = q.r + q.grow * Math.sqrt(q.age / q.life)
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, rr)
        const col = q.color || '236,110,40'
        g.addColorStop(0, `rgba(${col},${0.85 * fade})`); g.addColorStop(1, `rgba(${col},0)`)
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, Math.PI * 2); ctx.fill()
      } else if (q.kind === 'dust') {
        ctx.globalAlpha = fade * 0.85
        ctx.fillStyle = '#f26a1b'
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill()
      } else if (q.kind === 'cloud') {
        const img = assets.dust?.(q.age * 1000)
        if (img) { ctx.globalAlpha = 1; ctx.drawImage(img, q.x - q.w / 2, q.y - q.w * 0.375, q.w, q.w * 0.75) }
      } else drawShard(ctx, assets.shards, q)
    }
    ctx.globalAlpha = 1
    // 쏘기 전 영점은 조준점을 보여 준다(12-23 학생 시험: 안 보이면 무엇을 하는지 모른다). 탄착군을 겨루는 영점사격 모드만 숨긴다
    if (zeroView ? !zeroView.aim : !showAim) return
    // 조준 표시: 원(= 산탄이 퍼지는 범위) + 바깥 눈금 4개 + 가운데 점. 멀리서도 보이게 검은 테두리를 먼저 깐다
    aims.forEach((_, k) => drawReticle(k))
  }
  function drawReticle(k) {
    const { px, py } = aimPxOf(k), R = reticleRadius(), duel = aims.length > 1
    const shape = () => {
      ctx.beginPath(); ctx.arc(px, py, R, 0, Math.PI * 2)
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { ctx.moveTo(px + dx * R * 0.73, py + dy * R * 0.73); ctx.lineTo(px + dx * R * 1.4, py + dy * R * 1.4) }
    }
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 10; shape(); ctx.stroke()
    ctx.strokeStyle = duel ? DUEL_COLORS[k] : '#fff'; ctx.lineWidth = 5; shape(); ctx.stroke()
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = duel ? DUEL_COLORS[k] : '#fff'; ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill()
  }

  // 실제로 맞는 범위: 산탄 원(각도로는 거리와 무관) + 크게 그린 클레이 중 명중으로 쳐 주는 몫(가장 작게 그릴 때 기준)
  function reticleRadius() { return Math.max(28, f * 0.0125 * options.patternScale + (options.lead ? 0 : options.hitBox * drawnSize({ depth: Infinity }) / 2)) }

// 산탄이 지나간 쪽: 화면 위 클레이 궤적에서 조준점에 가장 가까운 순간을 찾는다.
  // 그 순간이 지나온 자리면 뒤(리드 부족), 갈 자리면 앞. 궤적에서 옆으로 더 멀면 위·아래·좌·우
  function missSide(tAt, k) {
    const p0 = project(cam, clayAt(clay, tAt).pos), a = aimPxOf(k)
    if (!p0) return undefined
    let best = { d: Math.hypot(a.px - p0.px, a.py - p0.py), tau: 0, p: p0 }
    for (let tau = -0.6; tau <= 0.6; tau += 0.02) {
      const c = clayAt(clay, Math.max(0, tAt + tau)), p = c.alive && project(cam, c.pos)
      if (!p) continue
      const d = Math.hypot(a.px - p.px, a.py - p.py)
      if (d < best.d) best = { d, tau, p }
    }
    if (Math.hypot(best.p.px - p0.px, best.p.py - p0.py) > best.d) return best.tau < 0 ? 'behind' : 'ahead'
    const rx = a.px - best.p.px, ry = a.py - best.p.py
    return Math.abs(rx) > Math.abs(ry) ? (rx > 0 ? 'right' : 'left') : ry < 0 ? 'high' : 'low'
  }
  function aimPxOf(k = 0) {
    const c = clampToScreen(aims[k].aim)
    return { px: ((c.u + 1) / 2) * W, py: ((1 - c.v) / 2) * H }
  }

  return {
    reticleRadius,
    setShowAim: (b) => { showAim = b },
    // 바람은 클레이마다 방향과 세기가 조금씩 바뀐다(차례가 시작될 때 정해져 깃발로 미리 보인다)
    setOptions: (o) => { options = { ...options, ...o }; windNow = o.wind ? (Math.random() < 0.5 ? -1 : 1) * o.wind * (0.6 + 0.4 * Math.random()) : 0 },
    setBg: (img) => { bgImg = img },
    setLayer: (fn) => { layer = fn },
    wind: () => windNow,
    setAim: (a, k = 0) => { aims[k].aim = a; aims[k].target = null },
    steerAim: (a, k = 0) => { aims[k].target = a },
    // 1대1: 조준점 n개, 클레이 하나에 각자 each발
    setShooters(n, each) { aims = Array.from({ length: n }, (_, k) => aims[k] ?? { aim: { u: 0, v: 0 }, target: null }); shotsEach = each; used = aims.map(() => 0) },
    aimPx: aimPxOf,
    blast(x, y, alpha = 0.85) { blasts.push({ x, y, alpha, age: 0 }) },
    markMiss({ ax, ay, cx, cy }) { particles.push({ kind: 'mark', x: ax, y: ay, cx, cy, vx: 0, vy: 0, life: 1.4, age: 0 }) },
    holdPoint: () => hold,
    setZeroView: (z) => { zeroView = z },
    // 높이는 얼추 맞는데 좌우만 벗어남: 폰 방향이 흘러간 것
    sideOff(k = 0, px = HOLD_PX) { const a = aimPxOf(k); return Math.abs(a.px - hold.px) > px && Math.abs(a.py - hold.py) <= 3 * HOLD_PX },
    nearHold() { const a = aimPxOf(0); return Math.hypot(a.px - hold.px, a.py - hold.py) <= HOLD_PX },
    clay: () => clay,
    simTime: () => simT,
    flying: () => !!clay && !resolved,
    abort() { clay = null; resolved = true },   // 교사가 중간에 끝냄: 판정 없이 치운다
    onResolve: (cb) => resolveCbs.push(cb),
    launch(dir, rand = Math.random, tMs = lastMs ?? 0) {
      if (clay && !resolved) return   // 날고 있는 클레이가 있으면 새로 던지지 않는다 (콜이 두 번 와도 한 번만)
      clay = launchClay({ dir, rand, speed: options.speed, wind: windNow })
      simT = 0; lastMs = tMs; shots = 0; resolved = false; used = aims.map(() => 0); duelHit = null
      // 지붕에서 튀어나오는 순간이 보이게 흙먼지를 일으킨다
      const roof = project(cam, ROOF)
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, s = 20 + Math.random() * 50
        particles.push({ kind: 'puff', color: '214,204,186', x: roof.px + (Math.random() - 0.5) * 60, y: roof.py, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 10 + Math.random() * 10, grow: 40, life: 0.7 + Math.random() * 0.4, age: 0 })
      }
    },
    tick(tMs) {
      const dt = lastMs === null ? 0 : Math.max(0, tMs - lastMs) / 1000
      lastMs = tMs
      const kk = 1 - Math.exp(-dt / AIM_TAU)
      for (const a of aims) if (a.target) a.aim = { u: a.aim.u + (a.target.u - a.aim.u) * kk, v: a.aim.v + (a.target.v - a.aim.v) * kk }
      if (duelHit && !resolved && tMs - duelHit.at >= TIE_MS) resolve({ ...duelHit.out, by: duelHit.by, final: true })
      const rate = tMs < stopUntil ? 0 : tMs < slowUntil ? SLOWMO.rate : 1
      if (clay && !resolved) {
        simT += dt * rate * options.pace
        const c = clayAt(clay, simT)
        // 50m를 넘으면 산탄이 닿지 않는다(judgeShot과 같은 거리). 그 자리에서 사라져 '늦었다'를 알려 준다
        if (!c.alive || Math.hypot(c.pos[0] - cam.pos[0], c.pos[1] - cam.pos[1], c.pos[2] - cam.pos[2]) > MAX_SHOT_M) resolve({ hit: false, smoke: false, missM: Infinity, final: true, by: [] })
      }
      for (const q of particles) {
        const d = dt * rate
        if (q.kind === 'shard') { stepShard(q, d); continue }
        q.age += d; q.x += q.vx * d; q.y += q.vy * d
        if (q.kind === 'ring' || q.kind === 'wave' || q.kind === 'mark') {} else if (q.kind === 'puff') { q.vx *= 1 - 2.5 * d; q.vy = q.vy * (1 - 2.5 * d) + 6 * d } else { q.vx *= 1 - 1.5 * d; q.vy = q.vy * (1 - 1.5 * d) + 25 * d }
      }
      for (const b of blasts) b.age += dt * rate
      blasts = blasts.filter((b) => b.age * 1000 < BLAST_MS)
      particles = particles.filter((q) => q.age < q.life)
      draw()
    },
    // 판정은 지금 화면에 그린 조준점이 아니라 실제 겨눈 방향(화면 밖이어도)으로
    fire(k = 0) {
      const duel = aims.length > 1
      if (!clay || resolved || !aims[k] || used[k] >= shotsEach || (duelHit && duelHit.by.includes(k))) return null
      used[k]++; shots++
      const { aim } = aims[k]
      // 1대1에서 상대가 먼저 맞힌 뒤라면 클레이는 이미 깨진 자리(그 순간 위치)로 판정
      let r = judgeShot({ clay, tSec: duelHit ? duelHit.t : simT, ray: rayFromScreen(cam, aim.u, aim.v), patternScale: options.patternScale, lead: options.lead })
      // 리드를 끈 연습에선 보이는 대로 맞는다: 크게 그린 클레이에 산탄 원이 닿으면 명중
      if (options.hitBox > 0 && !options.lead && !r.hit && r.patternR > 0) {
        const p = project(cam, clayAt(clay, duelHit ? duelHit.t : simT).pos), a = aimPxOf(k)
        if (p) {
          const R = drawnSize(p) / 2, d = Math.hypot(a.px - p.px, a.py - p.py)
          if (d <= R * options.hitBox + (f * r.patternR) / r.dist) r = { ...r, hit: true, smoke: d <= 0.2 * R * options.hitBox, missM: 0 }
        }
      }
      const miss = r.hit || !(r.patternR > 0) || duelHit ? undefined : missSide(r.tAt, k)
      const allUsed = used.every((u) => u >= shotsEach)
      const p0 = miss && project(cam, clayAt(clay, r.tAt).pos), a0 = aimPxOf(k)
      const out = { ...r, k, final: duel ? false : r.hit || shots >= 2, ...(miss ? { miss } : {}), ...(p0 ? { mark: { ax: a0.px, ay: a0.py, cx: p0.px, cy: p0.py } } : {}) }
      // 산탄이 퍼진 원을 잠깐 남긴다: 얼마나 빗나갔는지, 리드가 무엇인지 눈으로 보이게
      if (r.patternR > 0) { const a = aimPxOf(k); particles.push({ kind: 'ring', x: a.px, y: a.py, vx: 0, vy: 0, r: (f * r.patternR) / r.dist, life: 0.7, age: 0 }) }
      if (duel) {
        if (r.hit && duelHit) duelHit.by.push(k)
        else if (r.hit) { duelHit = { at: lastMs, t: simT, by: [k], out }; const p = project(cam, clayAt(clay, simT).pos); if (p) burst(p.px, p.py, (f * CLAY_D * SHOW_SCALE) / p.depth, r.smoke) }
        else if (allUsed && !duelHit) resolve({ ...out, by: [], final: true })
        return out
      }
      if (r.hit) {
        const p = project(cam, clayAt(clay, simT).pos)
        if (p) burst(p.px, p.py, (f * CLAY_D * SHOW_SCALE) / p.depth, r.smoke)
        stopUntil = lastMs + HIT_STOP_MS
        if (r.smoke) slowUntil = stopUntil + SLOWMO.ms
      }
      if (out.final) resolve(out)
      return out
    },
  }
}
