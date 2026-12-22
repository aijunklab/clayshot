import qrcode from 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm'
import { screenGeometry, anglesToScreen, screenToAngles, createAimFilter } from './src/aim.mjs'
import { createRange } from './src/range.mjs'
import { hostLink } from './src/link.mjs'
import { sanitizeMessage } from './src/protocol.mjs'
import { createSound } from './src/sound.mjs'
import { parseSettings, sanitizeSettings, withLevel, LEVELS } from './src/settings.mjs'
import { fitZero, applyZero, zeroTargets, onScreenCm } from './src/zero.mjs'

const $ = (id) => document.getElementById(id)
const local = new URLSearchParams(location.search).has('local')
const code = String(Math.floor(100000 + Math.random() * 900000))
const SETTINGS = 'clayshot-settings-v2'   // v2: 기본 난이도를 낮춰서, 예전에 저장된 어려운 값을 쓰지 않게
let settings = parseSettings(localStorage.getItem(SETTINGS))

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
const [cams, bg, low, mid, high] = await Promise.all([fetch('assets/cams.json').then((r) => r.json()), load('assets/range-3.jpg'), load('assets/clay-low.png'), load('assets/clay-mid.png'), load('assets/clay-high.png')])
const range = createRange($('cv').getContext('2d'), cams['3'], { bg, clay: { low, mid, high } }, settings)
let geo = screenGeometry(settings)
if (local) window.__range = range   // 개발용: 자동 점검 스크립트가 조준을 대신한다
let sound = null

// 설정
const fields = { sW: 'widthM', sD: 'distanceM', sQ: 'pullDelay', sH: 'holdCheck' }
// 연습 난이도: 첫 화면 버튼, 왼쪽 위 이름표(눌러서 다음 단계), 키보드 1·2·3. 첫 화면이 닫힌 뒤에도 바꿀 수 있게
const LEVEL_KEYS = Object.keys(LEVELS)
function setLevel(level) {
  settings = withLevel(settings, level)
  localStorage.setItem(SETTINGS, JSON.stringify(settings)); range.setOptions(settings)
  $('tagLevel').textContent = LEVELS[level].label
  for (const b of $('levels').children) b.setAttribute('aria-checked', String(b.dataset.level === level))
}
$('levels').addEventListener('click', (e) => e.target.dataset.level && setLevel(e.target.dataset.level))
$('tag').addEventListener('click', () => setLevel(LEVEL_KEYS[(LEVEL_KEYS.indexOf(settings.level) + 1) % 3]))
addEventListener('keydown', (e) => { const i = '123'.indexOf(e.key); if (i >= 0) setLevel(LEVEL_KEYS[i]) })
setLevel(settings.level)
$('sZ').checked = settings.mode === 'zero'
$('sZ').addEventListener('change', () => { settings = { ...settings, mode: $('sZ').checked ? 'zero' : 'practice' }; localStorage.setItem(SETTINGS, JSON.stringify(settings)) })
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

const aimFilter = createAimFilter()

// 영점: 영점사격 전에는 '영점 버튼을 누른 방향 = 트랩하우스 위'로 두고, 영점사격을 마치면 보정값을 쓴다
let zeroFit = null, zeroing = null, lastRaw = { yaw: 0, pitch: 0 }, bestGroup = Infinity
function toScreenAngles(a) {
  if (zeroFit) return applyZero(zeroFit, a)
  const h = screenToAngles(range.holdPoint(), geo)
  return { yaw: a.yaw + h.yaw, pitch: a.pitch + h.pitch }
}
const uvToPx = ({ u, v }) => ({ px: ((u + 1) / 2) * 1920, py: ((1 - v) / 2) * 1080 })
function startZero() {
  zeroFit = null
  const targets = zeroTargets(range.holdPoint())
  zeroing = { i: 0, targets, samples: [], marks: [] }
  range.setZeroView({ targets: targets.map(uvToPx), current: 0, marks: [] })
  callout('영점사격: 핸드폰으로 표적을 겨눠 쏘세요', 'pull', 2200)
  link.send(shooter, { t: 'state', phase: 'zero' })
}
function zeroShot() {
  const z = zeroing, t = screenToAngles(z.targets[z.i], geo), hitAt = toScreenAngles(lastRaw)
  z.samples.push({ a: { ...lastRaw }, t })
  z.marks.push(uvToPx(anglesToScreen(hitAt, geo)))
  callout(`${Math.round(onScreenCm(geo, t, hitAt))}cm`, 'miss', 900)
  z.i++
  range.setZeroView({ targets: z.targets.map(uvToPx), current: z.i < 3 ? z.i : -1, marks: z.marks })
  if (z.i < 3) return
  const fit = fitZero(z.samples, geo), cm = Math.round(fit.groupCm)
  if (fit.ok) {
    zeroFit = fit; bestGroup = Math.min(bestGroup, cm)
    callout(`영점 완료, 탄착군 ${cm}cm`, 'hit', 2400)
    if (settings.mode === 'zero') $('total').innerHTML = `${cm}<small>cm 최고 ${bestGroup}cm</small>`
  } else callout(Number.isFinite(cm) ? `탄착이 ${cm}cm로 흩어졌어요. 영점 다시` : '영점 다시', 'miss', 2400)
  setTimeout(() => {
    zeroing = null; range.setZeroView(null)
    if (!fit.ok) link.send(shooter, { t: 'state', phase: 'calib' })
    else if (settings.mode === 'zero') startZero()
    else link.send(shooter, { t: 'state', phase: 'aim' })
  }, 2400)
}
let pulling = false
let shooter = null, pingId = 0, pingSent = new Map(), rtts = [], hits = 0, shotClays = 0, results = []
const link = hostLink({
  code, signal,
  onPeer: (id) => { shooter = id; $('lobby').hidden = true; $('who').innerHTML = '사수<span>3번 사대</span>' },
  onMessage(id, raw) {
    const m = sanitizeMessage(raw)
    if (!m || id !== shooter) return
    if (m.t === 'aim') { lastRaw = aimFilter.feed(m, performance.now()); range.setAim(anglesToScreen(toScreenAngles(lastRaw), geo)) }
    else if (m.t === 'calib') { aimFilter.reset(); startZero() }
    else if (m.t === 'fire' && zeroing) zeroShot()
    else if ((zeroing || settings.mode === 'zero') && m.t === 'ready') return   // 영점사격 중엔 클레이를 부르지 않는다
    else if (m.t === 'ready' && !range.flying() && !pulling && settings.holdCheck && !range.nearHold()) {
      // 실제 사수처럼 트랩하우스 위에 총을 대야 콜이 된다
      callout('트랩하우스 위에 대고 멈추세요', 'miss', 1600)
      link.send(shooter, { t: 'state', phase: 'aim' })
    } else if (m.t === 'ready' && !range.flying() && !pulling) {
      // 배우는 단계라 견착 뒤 준비할 틈을 준다. 대기 시간을 ±0.35초 흔들어 타이밍을 외워 미리 쏘지 못하게
      pulling = true
      callout('풀!', 'pull'); sound?.pull()
      link.send(shooter, { t: 'state', phase: 'pull' })
      const wait = Math.max(0, settings.pullDelay + (Math.random() - 0.5) * 0.7)
      setTimeout(() => {
        pulling = false
        if (range.flying()) return
        range.launch(['left', 'center', 'right'][Math.floor(Math.random() * 3)], Math.random, performance.now())
        sound?.toss(); callout('')
        link.send(shooter, { t: 'state', phase: 'flying' })
      }, wait * 1000)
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

// 큰 화면 가운데 큰 글씨: 풀! / 명중! / 스모크볼! / 아깝다
let calloutTimer = 0
function callout(text, kind = '', ms = 0) {
  const el = $('callout')
  el.textContent = text; el.className = 'callout ' + kind; el.hidden = !text
  void el.offsetWidth; el.classList.add('show')
  clearTimeout(calloutTimer)
  if (ms) calloutTimer = setTimeout(() => (el.hidden = true), ms)
}

range.onResolve((r) => {
  shotClays++; if (r.hit) { hits++; sound?.smash(r.smoke) }
  if (r.hit) { const st = $('stage'); st.classList.remove('shake', 'shake-big'); void st.offsetWidth; st.classList.add(r.smoke ? 'shake-big' : 'shake') }
  if (r.smoke) callout('스모크볼!', 'hit big', 1400)
  else if (r.hit) callout('명중!', 'hit', 1200)
  else callout(r.missM < 0.6 ? `아깝다 ${Math.round(r.missM * 100)}cm` : '실중', 'miss', 1200)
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
