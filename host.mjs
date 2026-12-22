import qrcode from 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm'
import { screenGeometry, anglesToScreen } from './src/aim.mjs'
import { createRange } from './src/range.mjs'
import { hostLink } from './src/link.mjs'
import { sanitizeMessage } from './src/protocol.mjs'
import { createSound } from './src/sound.mjs'
import { parseSettings, sanitizeSettings } from './src/settings.mjs'

const $ = (id) => document.getElementById(id)
const local = new URLSearchParams(location.search).has('local')
const code = String(Math.floor(100000 + Math.random() * 900000))
const SETTINGS = 'clayshot-settings'
let settings = parseSettings(localStorage.getItem(SETTINGS))

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
const [cams, bg, low, mid, high] = await Promise.all([fetch('assets/cams.json').then((r) => r.json()), load('assets/range-3.jpg'), load('assets/clay-low.png'), load('assets/clay-mid.png'), load('assets/clay-high.png')])
const range = createRange($('cv').getContext('2d'), cams['3'], { bg, clay: { low, mid, high } }, settings)
let geo = screenGeometry(settings)
if (local) window.__range = range   // 개발용: 자동 점검 스크립트가 조준을 대신한다
let sound = null

// 설정
const fields = { sW: 'widthM', sD: 'distanceM', sP: 'patternScale', sS: 'speed', sL: 'lead' }
for (const [id, key] of Object.entries(fields)) {
  const el = $(id)
  if (el.type === 'checkbox') el.checked = settings[key]; else el.value = settings[key]
  el.addEventListener('change', () => {
    settings = sanitizeSettings({ ...settings, [key]: el.type === 'checkbox' ? el.checked : Number(el.value) })
    if (el.type !== 'checkbox') el.value = settings[key]
    localStorage.setItem(SETTINGS, JSON.stringify(settings))
    geo = screenGeometry(settings); range.setOptions(settings)
  })
}

// 방과 QR
const phoneUrl = new URL(`phone.html${local ? '?local' : ''}#${code}`, location.href).href
const qr = qrcode(0, 'M'); qr.addData(phoneUrl); qr.make()
const n = qr.getModuleCount()
let d = ''
for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
$('qr').innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`
$('code').textContent = code
$('start').addEventListener('click', () => {
  sound ||= createSound(); sound.unlock()
  document.documentElement.requestFullscreen?.().catch(() => {})
  $('start').textContent = '핸드폰 연결을 기다려요'
})

const signal = local ? (await import('./src/signal-local.mjs')).createLocalSignal() : (await import('./src/signal-firebase.mjs')).createFirebaseSignal()

let shooter = null, pingId = 0, pingSent = new Map(), rtts = [], hits = 0, shotClays = 0, results = []
const link = hostLink({
  code, signal,
  onPeer: (id) => { shooter = id; $('lobby').hidden = true; $('who').innerHTML = '사수<span>3번 사대</span>' },
  onMessage(id, raw) {
    const m = sanitizeMessage(raw)
    if (!m || id !== shooter) return
    if (m.t === 'aim') { const p = anglesToScreen(m, geo); range.setAim(p) }
    else if (m.t === 'ready' && !range.flying()) {
      // 실제 트랩은 콜 직후 기계가 바로 던진다: 사람이 타이밍을 외우지 못하게 0~0.3초만 흔든다
      setTimeout(() => {
        if (range.flying()) return
        range.launch(['left', 'center', 'right'][Math.floor(Math.random() * 3)], Math.random, performance.now())
        link.send(shooter, { t: 'state', phase: 'flying' })
      }, Math.random() * 300)
    } else if (m.t === 'fire') {
      const r = range.fire()
      if (r && !r.hit) $('mMiss').textContent = Number.isFinite(r.missM) ? `${r.missM.toFixed(2)} m` : '사거리 밖'
    } else if (m.t === 'pong' && pingSent.has(m.id)) {
      rtts = [...rtts.slice(-9), performance.now() - pingSent.get(m.id)]
      const med = [...rtts].sort((a, b) => a - b)[Math.floor(rtts.length / 2)]
      $('mRtt').textContent = `${Math.round(med)} ms`
    }
  },
})

range.onResolve((r) => {
  shotClays++; if (r.hit) { hits++; sound?.smash(r.smoke) }
  results.push(r.hit)
  $('dots').innerHTML = results.slice(-10).map((h) => `<i class="${h ? 'hit' : 'miss'}"></i>`).join('')
  $('total').innerHTML = `${hits}<small> / ${shotClays}</small>`
  if (shooter) link.send(shooter, { t: 'result', seq: shotClays % 10000, hit: r.hit, smoke: r.smoke })
})

setInterval(() => {
  if (!shooter) return
  pingId = (pingId + 1) % 10000
  pingSent.set(pingId, performance.now())
  link.send(shooter, { t: 'ping', id: pingId })
  $('mMode').textContent = link.modeOf(shooter) === 'direct' ? '직접' : '중계'
}, 1000)

// 한 프레임에서 오류가 나도 수업 중 화면이 멈추지 않게 다음 프레임을 먼저 예약한다
const frame = (t) => { requestAnimationFrame(frame); range.tick(t) }
requestAnimationFrame(frame)
