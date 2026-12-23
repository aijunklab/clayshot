// 첫 화면 연출: 클레이가 날아와 멈추고, 캐릭터를 누르면 쏴서 터뜨린다. 그리는 동안만 돌고 끝나면 멈춘다
const W = 1920, H = 1080

// 원반을 안쪽 5조각 + 바깥 10조각으로 깬다. 좌표는 그림 가운데가 0, 반지름 1
export function shardPolys(rand = Math.random) {
  const ring = (n, r, jr, ja) => Array.from({ length: n }, (_, i) => {
    const a = ((i + (rand() - 0.5) * ja) / n) * Math.PI * 2, k = r + (rand() - 0.5) * jr
    return [Math.cos(a) * k, Math.sin(a) * k]
  })
  const inner = ring(5, 0.48, 0.16, 0.5), outer = ring(10, 1.25, 0, 0.5), out = []
  for (let i = 0; i < 5; i++) {
    const a = inner[i], b = inner[(i + 1) % 5]
    out.push([[0, 0], a, b])
    out.push([a, outer[i * 2], outer[i * 2 + 1], b])
    out.push([b, outer[i * 2 + 1], outer[(i * 2 + 2) % 10]])
  }
  return out
}

export function createHomeFx({ stage, hero, floor, shooter, canvas, letters, sound }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const ctx = canvas.getContext('2d')
  canvas.width = W; canvas.height = H
  const muzzle = shooter.querySelector('i')
  let timers = [], anims = [], parts = [], raf = 0, busy = false
  const later = (ms, fn) => timers.push(setTimeout(fn, ms))
  const play = (el, kf, opt) => { const a = el.animate(kf, opt); anims.push(a); return a }

  function stop() {
    timers.forEach(clearTimeout); anims.forEach((a) => a.cancel()); cancelAnimationFrame(raf)
    timers = []; anims = []; parts = []; busy = false
    ctx.clearRect(0, 0, W, H); hero.style.visibility = floor.style.visibility = ''
  }
  const jolt = (up) => letters.forEach((el, i) => play(el, [{ transform: 'none' }, { transform: `translateY(${-up * (i === 1 || i === 2 ? 1 : 0.55)}cqw)`, offset: 0.3 }, { transform: 'none' }], { duration: 420, delay: Math.abs(i - 1.5) * 35, easing: 'cubic-bezier(.3,0,.2,1)' }))

  // 먼 하늘에서 돌며 날아와 가운데에 쿵
  function arrive(delay = 0) {
    hero.style.visibility = floor.style.visibility = ''
    if (calm) return
    busy = true
    play(hero, [
      { transform: 'translate(calc(-50% + 45cqw), -15cqw) rotate(250deg) scale(.02)', opacity: 0, easing: 'cubic-bezier(.3,.3,.6,.8)' },
      { opacity: 1, offset: 0.1 },
      { transform: 'translate(calc(-50% + 21cqw), -17cqw) rotate(110deg) scale(.3)', opacity: 1, offset: 0.5, easing: 'cubic-bezier(.3,.1,.5,1)' },
      { transform: 'translate(-50%, .8cqw) rotate(-10deg) scale(1.07)', opacity: 1, offset: 0.84, easing: 'ease-out' },
      { transform: 'translate(-50%, 0) rotate(-6deg) scale(1)', opacity: 1 },
    ], { duration: 1150, delay, fill: 'backwards' })
    play(floor, [{ opacity: 0, transform: 'translateX(-50%) scale(.3)' }, { opacity: 0, transform: 'translateX(-50%) scale(.3)', offset: 0.55 }, { opacity: 1, transform: 'translateX(-50%) scale(1)' }], { duration: 1000, delay, fill: 'backwards' })
    later(delay + 930, () => jolt(1.1))
    later(delay + 1150, () => { busy = false })
  }

  // 처음 접속: 글자가 솟고, 그 위로 클레이가 날아든다
  function intro() {
    if (!calm) letters.forEach((el, i) => play(el, [{ transform: 'translateY(6cqw)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 620, delay: i * 70, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'backwards' }))
    arrive(420)
  }

  function fire() {
    sound()?.shot()
    if (calm) return
    play(shooter, [{ transform: 'none' }, { transform: 'translate(-.9cqw, .15cqw) rotate(-7deg)', offset: 0.18 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' })
    play(muzzle, [{ opacity: 1, transform: 'translate(-50%, -50%) rotate(-20deg) scale(.4)' }, { opacity: 1, transform: 'translate(-50%, -50%) rotate(-20deg) scale(1)', offset: 0.4 }, { opacity: 0, transform: 'translate(-50%, -50%) rotate(-20deg) scale(1.2)' }], { duration: 150 })
  }

  function shoot() {
    if (busy || stage.dataset.s !== 'home') return
    if (calm) return fire()
    busy = true
    fire()
    later(80, () => { burst(); sound()?.smash(true); hero.style.visibility = floor.style.visibility = 'hidden'; jolt(1.8) })
    later(1250, () => { sound()?.toss(); arrive() })
  }

  const puffImg = (rgb) => {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, `rgba(${rgb},.8)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, 128, 128)
    return c
  }
  let shards = null, puffs = null
  // 클레이 그림을 조각 모양대로 한 번만 오려 둔다
  function cut() {
    const w = W * 0.38, h = (w * hero.naturalHeight) / hero.naturalWidth, rx = w * 0.5, ry = h * 0.5
    puffs = [puffImg('255,140,60'), puffImg('255,236,214')]
    shards = shardPolys().map((poly) => {
      const p = poly.map(([x, y]) => [x * rx, y * ry]), xs = p.map((q) => q[0]), ys = p.map((q) => q[1])
      const x0 = Math.max(-rx, Math.min(...xs)), x1 = Math.min(rx, Math.max(...xs)), y0 = Math.max(-ry, Math.min(...ys)), y1 = Math.min(ry, Math.max(...ys))
      const c = document.createElement('canvas'); c.width = Math.ceil(x1 - x0) || 1; c.height = Math.ceil(y1 - y0) || 1
      const x = c.getContext('2d'); x.translate(-x0, -y0)
      x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.clip()
      x.drawImage(hero, -rx, -ry, w, h)
      return { img: c, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
    })
  }
  function burst() {
    if (!shards) cut()
    const s = stage.getBoundingClientRect(), r = hero.getBoundingClientRect(), k = W / s.width
    const x = (r.left + r.width / 2 - s.left) * k, y = (r.top + r.height / 2 - s.top) * k, R = Math.random
    for (let i = 0; i < 9; i++) { const a = R() * 6.28, d = R() * 170; parts.push({ img: puffs[i % 2], x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.7, vx: Math.cos(a) * 90, vy: Math.sin(a) * 60 - 30, g: 0, s: 1.6 + R(), grow: 2.6, rot: 0, vr: 0, age: 0, life: 0.7 + R() * 0.4 }) }
    for (const q of shards) {
      const a = Math.atan2(q.cy, q.cx) + (R() - 0.5) * 0.5, v = 420 + R() * 620
      parts.push({ img: q.img, x: x + q.cx, y: y + q.cy, vx: Math.cos(a) * v + 180, vy: Math.sin(a) * v - 330, g: 1700, s: 1, grow: -0.25, rot: -0.1, vr: (R() - 0.5) * 11, age: 0, life: 1.05 + R() * 0.2 })
    }
    for (let i = 0; i < 46; i++) { const a = R() * 6.28, v = 300 + R() * 1200, q = shards[i % shards.length]; parts.push({ img: q.img, x: x + Math.cos(a) * 90, y: y + Math.sin(a) * 60, vx: Math.cos(a) * v + 160, vy: Math.sin(a) * v - 260, g: 1500, s: 0.05 + R() * 0.09, grow: 0, rot: a, vr: (R() - 0.5) * 24, age: 0, life: 0.7 + R() * 0.5 }) }
    let last = performance.now()
    const tick = (now) => {
      const dt = Math.min(0.04, (now - last) / 1000); last = now
      ctx.clearRect(0, 0, W, H)
      parts = parts.filter((p) => (p.age += dt) < p.life)
      for (const p of parts) {
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt
        const f = p.age / p.life, z = Math.max(0.01, p.s + p.grow * f)
        ctx.globalAlpha = Math.min(1, (1 - f) * (p.g ? 3 : 1)); ctx.setTransform(Math.cos(p.rot) * z, Math.sin(p.rot) * z, -Math.sin(p.rot) * z, Math.cos(p.rot) * z, p.x, p.y)
        ctx.drawImage(p.img, -p.img.width / 2, -p.img.height / 2)
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1
      if (parts.length) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  return { intro, arrive, fire, shoot, stop }
}
