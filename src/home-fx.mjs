import { createBlast, BLAST_W, BLAST_H } from './blast.mjs'
import { shatter, stepShard, drawShard } from './shards.mjs'

// 첫 화면 연출: 클레이가 날아와 멈추고, 캐릭터를 누르면 쏴서 터뜨린다. 그리는 동안만 돌고 끝나면 멈춘다
const W = 1920, H = 1080

export function createHomeFx({ stage, hero, floor, shooter, muzzle, canvas, letters, sound }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const ctx = canvas.getContext('2d')
  canvas.width = W; canvas.height = H
  const mz = muzzle.getContext('2d'), blastAt = createBlast('assets/muzzle.webp')
  const dustAt = createBlast('assets/clay-dust.webp'), shards = new Image(); shards.src = 'assets/clay-shards.webp'
  let timers = [], anims = [], parts = [], raf = 0, mzRaf = 0, busy = false
  const later = (ms, fn) => timers.push(setTimeout(fn, ms))
  const play = (el, kf, opt) => { const a = el.animate(kf, opt); anims.push(a); return a }

  function stop() {
    timers.forEach(clearTimeout); anims.forEach((a) => a.cancel()); cancelAnimationFrame(raf); cancelAnimationFrame(mzRaf)
    timers = []; anims = []; parts = []; busy = false
    ctx.clearRect(0, 0, W, H); mz.clearRect(0, 0, BLAST_W, BLAST_H); hero.style.visibility = floor.style.visibility = ''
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
    later(delay + 1150, () => { busy = false })
  }

  function fire() {
    sound()?.shot()
    if (calm) return
    play(shooter, [{ transform: 'none' }, { transform: 'translate(-.9cqw, .15cqw) rotate(-7deg)', offset: 0.18 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' })
    play(shooter, [{ filter: 'brightness(1.3) saturate(1.15)' }, { filter: 'none' }], { duration: 170 })   // 불꽃 빛을 받는다
    blast()
  }

  function blast() {
    cancelAnimationFrame(mzRaf)
    const t0 = performance.now()
    const tick = (now) => {
      const img = blastAt(now - t0)
      mz.clearRect(0, 0, BLAST_W, BLAST_H)
      if (!img) return
      mz.drawImage(img, 0, 0)
      mzRaf = requestAnimationFrame(tick)
    }
    mzRaf = requestAnimationFrame(tick)
  }

  function shoot() {
    if (busy || stage.dataset.s !== 'home') return
    if (calm) return fire()
    busy = true
    fire()
    later(80, () => { burst(); sound()?.smash(true); hero.style.visibility = floor.style.visibility = 'hidden'; jolt(.9) })
    later(1250, () => { sound()?.toss(); arrive() })
  }

  function burst() {
    const s = stage.getBoundingClientRect(), r = hero.getBoundingClientRect(), k = W / s.width
    // 그림 속 클레이는 한가운데보다 살짝 위에 있고, 너비의 36%가 반지름이다
    const x = (r.left + r.width / 2 - s.left) * k, y = (r.top + r.height * 0.43 - s.top) * k, R = hero.offsetWidth * k * 0.36, D = R * 6
    parts = shatter({ x, y, R, rot: -0.1, chips: 40 })
    const t0 = performance.now(); let last = t0
    const tick = (now) => {
      const dt = Math.min(0.04, Math.max(0, now - last) / 1000); last = now
      ctx.clearRect(0, 0, W, H)
      const dust = dustAt(now - t0)
      if (dust) ctx.drawImage(dust, x - D / 2, y - D * 0.375, D, D * 0.75)
      parts = parts.filter((p) => stepShard(p, dt))
      for (const p of parts) drawShard(ctx, shards, p)
      if (parts.length || dust) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  return { arrive, fire, shoot, stop }
}
