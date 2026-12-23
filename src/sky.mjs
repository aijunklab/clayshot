// 사격장 분위기: 날씨 색감(배경을 처음에 한 번만 보정), 흐르는 구름, 가끔 새 떼, 비·눈, 바람 깃발.
// 매 프레임엔 점·선만 그려서 느린 학교 컴퓨터에도 가볍다(F 키 '초당 그림'으로 확인)
export const WEATHERS = ['맑음', '해질녘', '비', '눈', '야간']
const LOOK = {
  해질녘: { filter: 'sepia(.35) saturate(1.5) hue-rotate(-12deg) brightness(.85)', stops: ['rgba(255,120,40,.45)', 'rgba(255,160,80,.15)', 'rgba(40,20,60,.25)'] },
  비: { filter: 'brightness(.72) saturate(.6) contrast(.9)', stops: ['rgba(90,100,115,.45)', 'rgba(75,85,98,.3)', 'rgba(60,70,80,.2)'] },
  눈: { filter: 'brightness(1.08) saturate(.35) contrast(.9)', stops: ['rgba(220,228,238,.55)', 'rgba(240,244,250,.15)', 'rgba(255,255,255,.35)'] },
  야간: { filter: 'brightness(.4) saturate(.6)', stops: ['rgba(10,20,50,.7)', 'rgba(10,20,40,.3)', 'rgba(0,0,0,.2)'] },
}
export const pickWeather = (w, rand = Math.random) => (w === '랜덤' ? WEATHERS[Math.floor(rand() * WEATHERS.length)] : WEATHERS.includes(w) ? w : '맑음')

export function tintedBg(bg, name) {
  const L = LOOK[name]
  if (!L) return bg
  const c = document.createElement('canvas'); c.width = bg.naturalWidth || bg.width; c.height = bg.naturalHeight || bg.height
  const x = c.getContext('2d')
  x.filter = L.filter; x.drawImage(bg, 0, 0, c.width, c.height); x.filter = 'none'
  const g = x.createLinearGradient(0, 0, 0, c.height)
  L.stops.forEach((s, i) => g.addColorStop(i / 2, s))
  x.fillStyle = g; x.fillRect(0, 0, c.width, c.height)
  return c
}

export function createSky(W, H, rand = Math.random) {
  const TOP = H * 0.2   // 나무 줄 위 하늘
  let weather = '맑음', last = null, t = 0, birds = null, birdIn = 12
  const cloudImg = document.createElement('canvas'); cloudImg.width = 560; cloudImg.height = 220   // 덩어리가 가장자리에 잘리지 않게 넉넉히
  const cx = cloudImg.getContext('2d')
  for (let i = 0; i < 9; i++) {
    const x = 110 + i * 40 + rand() * 20, y = 115 + (rand() - 0.5) * 36, r = 36 + rand() * 34
    const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const clouds = Array.from({ length: 5 }, () => ({ x: rand() * W, y: H * 0.02 + rand() * (TOP - H * 0.08), s: 0.6 + rand() * 0.8, v: 5 + rand() * 9 }))
  // 비: 먼 비는 가늘고 옅고 느리게, 가까운 비는 길고 빠르게. 세 겹으로 나눠 깊이를 만든다
  const RAIN = [{ n: 260, l: 16, v: 900, w: 1, a: 0.2 }, { n: 120, l: 38, v: 1500, w: 1.4, a: 0.3 }, { n: 26, l: 95, v: 2500, w: 2.2, a: 0.26 }]
  const rain = RAIN.map((R) => Array.from({ length: R.n }, () => ({ x: rand() * W * 1.2, y: rand() * H, k: 0.75 + rand() * 0.5 })))
  // 잔디에 떨어져 튀는 물방울: 앞쪽일수록 크다
  const GROUND = H * 0.4, splashAt = () => { const d = rand() ** 0.7; return { x: rand() * W, y: GROUND + d * (H - GROUND), s: 1.5 + d * 6, t: 0 } }
  const splashes = Array.from({ length: 70 }, () => ({ ...splashAt(), t: rand() }))
  const flakes = Array.from({ length: 220 }, () => ({ x: rand() * W, y: rand() * H, r: 1.5 + rand() * 3.5, v: 40 + rand() * 70, ph: rand() * 6.3 }))

  function step(dt) {
    t += dt
    for (const c of clouds) { c.x += c.v * dt; if (c.x > W + 50) { c.x = -cloudImg.width * c.s; c.y = H * 0.02 + rand() * (TOP - H * 0.08) } }
    if (weather === '비') {
      rain.forEach((list, i) => { const { l, v } = RAIN[i]; for (const d of list) { d.y += v * d.k * dt; d.x -= v * d.k * 0.14 * dt; if (d.y > H) { d.y = -l * d.k; d.x = rand() * W * 1.2 } } })
      for (const s of splashes) if ((s.t += dt / 0.22) >= 1) Object.assign(s, splashAt())
    }
    if (weather === '눈') for (const f of flakes) { f.y += f.v * dt; f.x += Math.sin(t * 1.3 + f.ph) * 18 * dt; if (f.y > H) { f.y = -5; f.x = rand() * W } }
    // 가끔 멀리서 새 떼가 지나간다(비·눈·야간엔 쉰다)
    if (!birds && (birdIn -= dt) <= 0 && !['비', '눈', '야간'].includes(weather)) {
      const dir = rand() < 0.5 ? 1 : -1
      birds = { dir, x: dir > 0 ? -80 : W + 80, y: H * 0.06 + rand() * H * 0.1, v: 70 + rand() * 40, list: Array.from({ length: 4 + Math.floor(rand() * 4) }, (_, i) => ({ dx: -i * 26 * dir + (rand() - 0.5) * 20, dy: (rand() - 0.5) * 34, ph: rand() * 6.3 })) }
    }
    if (birds) { birds.x += birds.v * birds.dir * dt; if (birds.x < -300 || birds.x > W + 300) { birds = null; birdIn = 25 + rand() * 30 } }
  }

  function flag(ctx, wind) {
    // 바람 깃발: 오른쪽 둔덕 위 깃대. 바람 부는 쪽으로 날리고, 셀수록 길다
    const px = W * 0.88, top = H * 0.2, s = Math.sign(wind), len = 34 + Math.min(2, Math.abs(wind)) * 30
    ctx.strokeStyle = weather === '야간' ? 'rgba(190,195,205,.85)' : 'rgba(40,40,40,.85)'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, top + 78); ctx.stroke()
    const wave = Math.sin(t * (6 + Math.abs(wind) * 3)) * 5
    ctx.fillStyle = '#e8562a'
    ctx.beginPath(); ctx.moveTo(px, top + 2); ctx.quadraticCurveTo(px + s * len * 0.5, top + 6 + wave, px + s * len, top + 12 + wave * 0.6); ctx.lineTo(px, top + 24); ctx.closePath(); ctx.fill()
  }

  return {
    setWeather(w) { weather = w },
    weather: () => weather,
    // 사격장 그림 위에 얹는다: 구름·새는 배경 바로 위, 비·눈은 맨 앞
    draw(ctx, tMs, wind = 0) {
      const dt = last === null ? 0 : Math.min(0.1, (tMs - last) / 1000); last = tMs
      step(dt)
      ctx.save()
      ctx.globalAlpha = weather === '야간' ? 0.06 : weather === '비' ? 0.2 : weather === '해질녘' ? 0.28 : 0.38
      for (const c of clouds) ctx.drawImage(cloudImg, c.x, c.y, cloudImg.width * c.s, cloudImg.height * c.s)
      ctx.globalAlpha = 1
      if (birds) {
        ctx.strokeStyle = 'rgba(30,30,30,.7)'; ctx.lineWidth = 2; ctx.beginPath()
        for (const b of birds.list) {
          const x = birds.x + b.dx, y = birds.y + b.dy, flap = Math.sin(t * 9 + b.ph) * 4
          ctx.moveTo(x - 8, y - flap); ctx.lineTo(x, y); ctx.lineTo(x + 8, y - flap)
        }
        ctx.stroke()
      }
      if (wind) flag(ctx, wind)
      if (weather === '비') {
        rain.forEach((list, i) => {
          const { l, w, a } = RAIN[i]
          ctx.strokeStyle = `rgba(225,233,242,${a})`; ctx.lineWidth = w; ctx.beginPath()
          for (const d of list) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - l * d.k * 0.14, d.y + l * d.k) }
          ctx.stroke()
        })
        ctx.strokeStyle = 'rgba(230,238,245,.38)'; ctx.lineWidth = 1.3; ctx.beginPath()
        for (const s of splashes) {
          const r = s.s * (0.4 + s.t), up = s.s * 1.5 * Math.sin(s.t * Math.PI)
          ctx.moveTo(s.x - r * 0.5, s.y - up * 0.3); ctx.lineTo(s.x - r, s.y - up)
          ctx.moveTo(s.x + r * 0.5, s.y - up * 0.3); ctx.lineTo(s.x + r, s.y - up)
          ctx.moveTo(s.x, s.y - up * 0.6); ctx.lineTo(s.x, s.y - up * 1.3)
        }
        ctx.stroke()
      } else if (weather === '눈') {
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath()
        for (const f of flakes) { ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2) }
        ctx.fill()
      }
      ctx.restore()
    },
  }
}
