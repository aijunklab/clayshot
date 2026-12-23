import { forwardFromOrientation, aimAngles } from './src/aim.mjs'
import { phoneLink } from './src/link.mjs'
import { sanitizeMessage } from './src/protocol.mjs'
import { phoneView, GUN, gunFrame } from './src/phone-view.mjs'
import { createSound } from './src/sound.mjs'
import { chartSvg } from './src/growth.mjs'

const $ = (id) => document.getElementById(id)
const code = location.hash.slice(1)
const local = new URLSearchParams(location.search).has('local')
// 창을 닫았다 다시 열어도 큰 화면이 같은 학생으로 알아보게 기기에 기억한다(탭마다 따로면 '이미 고른 이름'이 되어 못 들어온다)
// 개발용 ?local은 한 브라우저에 가짜 폰 여러 개라 탭마다 따로
const idStore = local ? sessionStorage : localStorage
const peerId = idStore.getItem('clayshot-peer') || Math.random().toString(36).slice(2, 12)
try { idStore.setItem('clayshot-peer', peerId) } catch {}

const state = { phase: 'connect', shotsLeft: 2, result: null, seat: null, roster: null }
const SEATED = ['calib', 'zero', 'aim', 'pull', 'flying', 'result']
let forward = null, center = null, seq = 0, sound = null, lastAimAt = 0, resultTimer = 0
const GUN_PHASES = ['zero', 'aim', 'pull', 'flying']
let drag = null, aimSince = 0
$('gun').replaceChildren(...GUN.map((n) => Object.assign(new Image(), { src: `assets/gun/${n}.webp`, alt: '' })))

function render() {
  const v = phoneView(state)
  $('app').dataset.phase = state.phase
  $('app').dataset.tint = state.tint ?? ''
  $('app').classList.toggle('hit', !!state.result?.hit)
  $('title').textContent = v.title
  $('body').textContent = v.body
  $('action').hidden = !v.button
  $('action').textContent = v.button || ''
  // 총 화면: 쏘는 동안은 폰 전체가 총이다
  const gun = GUN_PHASES.includes(state.phase), load = state.phase === 'aim' ? state.load : null
  $('app').dataset.gun = !gun ? '' : load ? 'open' : 'closed'
  ;[...$('gun').children].forEach((im, i) => im.classList.toggle('on', i === gunFrame(load)))
  $('load').hidden = !load || load.shells >= 2
  // 아이폰엔 웹 진동 기능이 없다. 손가락이 진짜 스위치를 누를 때만 톡 하고 울려서, 쏘는 동안 투명한 스위치를 화면에 깐다.
  // 울림은 손을 뗄 때 나므로 결과 화면으로 넘어가도 잠깐 남겨 둔다
  $('tap').hidden = !!navigator.vibrate || !['zero', 'aim', 'pull', 'flying', 'result'].includes(state.phase) || !!load
  $('swipe').hidden = !load || load.shells < 2 || load.close > 0
  $('again').hidden = state.phase !== 'aim' || !!load
  $('shells').hidden = state.phase !== 'flying'
  $('names').hidden = state.phase !== 'pick'
  $('me').hidden = state.phase !== 'me'
  $('coach').hidden = state.phase !== 'coach'
  // 관전 예측
  const gp = state.phase === 'guess' ? state.guess : state.phase === 'gres' ? state.gres : null
  $('guess').hidden = state.phase !== 'guess'
  $('gscore').hidden = !gp
  $('app').classList.toggle('gok', state.phase === 'gres' && state.gres?.ok === true)
  if (gp) {
    $('gPts').textContent = `${gp.pts}점`
    $('gTopRow').hidden = !state.gres?.top || state.phase !== 'gres'
    $('gTop').textContent = state.gres?.top ? `${state.gres.top} ${state.gres.tp}점` : ''
  }
  if (state.phase === 'guess') for (const b of $('guess').querySelectorAll('button')) { b.setAttribute('aria-pressed', String(state.guess.v === (b.dataset.v === '1'))); b.disabled = !!state.guess.closed }
  // 영점을 맞추기 전까지만 이름을 되돌릴 수 있다(그 뒤엔 기록이 섞이니 선생님이 사대 칸에서 뺀다)
  $('namebox').hidden = !(['wait', 'turn'].includes(state.phase) && state.seat && !center)
  $('myName').textContent = state.seat?.name ?? ''
  if (state.phase === 'pick') {
    $('names').replaceChildren(...(state.roster?.list ?? []).map((s) => {
      const b = document.createElement('button')
      // 이미 들어간 이름도 누를 수 있다: 폰을 바꾼 학생이 선생님 허락을 받아 이어서 쏜다
      b.type = 'button'; b.textContent = s.label; b.className = s.taken ? 'taken' : ''; b.dataset.id = s.id
      return b
    }))
  }
  // 1대1은 클레이당 1발이라 탄피도 하나만
  ;[...$('shells').children].forEach((el, i) => { el.classList.toggle('spent', i >= state.shotsLeft); el.hidden = !!state.tint && i > 0 })
}
const go = (phase, extra = {}) => { Object.assign(state, { phase }, extra); render() }

if (!local) await (await import('./src/link.mjs')).loadIce()
const signal = local ? (await import('./src/signal-local.mjs')).createLocalSignal() : (await import('./src/signal-firebase.mjs')).createFirebaseSignal()
const makeLink = () => phoneLink({
  code, peerId, signal,
  onMode: (m) => { $('mode').className = `mode ${m}`; $('mode').textContent = m === 'direct' ? '직접 연결' : '중계 연결' },
  onMessage(raw) {
    const m = sanitizeMessage(raw)
    if (!m) return
    if (m.t === 'ping') link.send({ t: 'pong', id: m.id })
    else if (m.t === 'zq') link.send({ t: 'za', ok: !!center })
    else if (m.t === 'roster') { center = null; go('pick', { roster: m, asking: false }) }
    else if (m.t === 'seat') {
      state.seat = m
      if (!m.turn) { center = null; go('wait') }
      else if (!SEATED.includes(state.phase) && state.phase !== 'turn' && state.phase !== 'me' && !center) { navigator.vibrate?.([200, 100, 200]); sound?.clear(); go('turn') }
      else render()
    }
    else if (m.t === 'state' && m.phase === 'wait') go('wait', { tint: null })
    else if (m.t === 'state' && m.phase === 'zero') go('zero', { shotsLeft: 3 })
    else if (m.t === 'state' && m.phase === 'calib') { center = null; go(forward ? 'calib' : 'turn') }   // 새로 연 폰은 센서부터 켠다
    else if (m.t === 'state' && m.phase === 'aim' && !center) go('calib')   // 영점을 잃은 폰(화면 껐다 켬): 쏘기 전에 다시 맞춘다
    else if (m.t === 'state' && m.phase === 'aim') startAim(m.load)   // 겨눈 곳이 틀려 풀이 안 됐을 때도 온다(그땐 장전 없이)
    else if (m.t === 'state' && m.phase === 'pull') go('pull', { result: null, tint: m.tint ?? null })
    else if (m.t === 'state' && m.phase === 'flying') go('flying', { shotsLeft: m.shots ?? 2, result: null, tint: m.tint ?? null })
    else if (m.t === 'stage') { state.lv = m; navigator.vibrate?.(m.ok ? [60, 60, 60, 60, 200] : [300]); state.phase === 'result' ? render() : go('result') }
    else if (m.t === 'coach') showCoach(m)
    // 관전 예측은 사대에 선 폰(내 차례 준비 중)은 건드리지 않는다
    else if (m.t === 'guess' && !SEATED.includes(state.phase) && state.phase !== 'coach') go('guess', { guess: { ...m, v: undefined, closed: false } })
    else if (m.t === 'gclose' && state.phase === 'guess') { state.guess.closed = true; render() }
    else if (m.t === 'gres' && ['guess', 'gres'].includes(state.phase)) { if (m.ok) navigator.vibrate?.([40, 40, 40]); go('gres', { gres: m }) }
    else if (m.t === 'me') { clearTimeout(resultTimer); showMe(m) }
    else if (m.t === 'result') {
      if (m.hit) buzz(6)
      if (m.hit) navigator.vibrate ? navigator.vibrate([60, 30, 200]) : sound?.smash(m.smoke)   // 아이폰은 진동 대신 소리로
      const spent = 2 - state.shotsLeft
      if (!state.tint && spent > 0) setTimeout(() => sound?.eject(spent), 450)   // 총성과 깨지는 소리가 지나간 뒤
      go('result', { result: m, lv: null })
      clearTimeout(resultTimer)
      resultTimer = setTimeout(() => go('wait'), 1500)   // 다음 차례는 큰 화면이 'aim'으로 알려 준다
    }
  },
})
let link = code ? makeLink() : null

function onOrientation(e) {
  if (e.alpha == null) return
  forward = forwardFromOrientation(e.alpha, e.beta, e.gamma)
  if (state.phase === 'nosensor' && state.seat?.turn) go('calib')   // 첫 값이 늦게 오는 안드로이드: 늦게라도 오면 이어서 쓴다
  if (!center || !SEATED.includes(state.phase)) return
  const now = performance.now()
  if (now - lastAimAt >= (link.mode() === 'direct' ? 12 : 33)) { lastAimAt = now; link.send({ t: 'aim', ...aimAngles(forward, center) }) }
}

const keepAwake = () => navigator.wakeLock?.request('screen').catch(() => {})
// 화면이 꺼졌다 켜지면: 직접 연결은 끊긴 줄 모른 채 반쯤 죽어 있고(알아채기까지 최대 30초),
// 연결만 새로 맺고 영점은 그대로 쓴다: 감도와 상하는 안 변하고, 틀어진 좌우는 풀을 누를 때 큰 화면이 다시 잡는다
let wasHidden = false
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { wasHidden = true; return }
  keepAwake()
  if (!wasHidden || !link) return
  wasHidden = false
  link.close(); link = makeLink()
})

let sensorAsked = null
function turnOnSensor() {
  sensorAsked ||= (async () => {
    sound = createSound(); sound.unlock()
    try {
      if (typeof DeviceOrientationEvent?.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return false
    } catch { return false }
    sound.unlock()   // 허용 창이 뜨는 동안 아이폰이 소리를 멈춘다
    addEventListener('deviceorientation', onOrientation)
    keepAwake()
    return true
  })()
  return sensorAsked
}
// 사대에 서면: 센서 값이 오면 영점, 2초 안에 안 오면 센서 없음
async function standOnPad() {
  if (!(await turnOnSensor())) return go('nosensor')
  if (forward) return go('calib')
  setTimeout(() => go(forward ? 'calib' : 'nosensor'), 2000)
}

document.addEventListener('pointerdown', () => sound?.unlock())
// 아이폰은 손을 뗀 탭에서만 소리를 켜 준다. 그래도 안 켜지면 알려서 볼륨 문제와 구별한다
document.addEventListener('click', (e) => {
  if (!sound || !e.isTrusted) return
  sound.unlock(true)
  setTimeout(() => { $('mute').hidden = sound.ok() }, 600)
})
// 아이폰 울림은 세기를 못 정한다: 톡을 이어 붙여 드르륵. iOS 26.5부터는 코드로 못 울려 손가락 탭의 톡 한 번만 난다
const buzz = (n) => { if (!navigator.vibrate) for (let i = 0; i < n; i++) setTimeout(() => $('tap').click(), i * 45) }

// 주소창을 가리고 폰 전체를 총으로. 누른 순간에만 켤 수 있어 사대에 선 동안은 풀려도 다음 누르기에 다시 켠다
// 아이폰 사파리엔 이 기능이 없어 그대로 둔다. 눕혀 휘둘러도 화면이 돌지 않게 세로로 잠근다
document.addEventListener('click', () => {
  if (document.fullscreenElement || !['pick', 'turn', ...SEATED].includes(state.phase)) return
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('portrait')).catch(() => {})
})
$('action').addEventListener('click', () => {
  if (state.phase === 'turn') standOnPad()
  else if (state.phase === 'calib' && forward) { center = forward; link.send({ t: 'calib' }); go('zero', { shotsLeft: 3 }) }
})
$('guess').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-v]')
  if (!b || state.guess?.closed) return
  state.guess.v = b.dataset.v === '1'
  link.send({ t: 'g', v: state.guess.v })
  render()
})
$('names').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-id]')
  if (!b || b.disabled) return
  if (b.className === 'taken' && !confirm('이 이름은 다른 폰으로 들어가 있어요. 폰을 바꿨다면 선생님께 허락을 받을까요?')) return
  turnOnSensor()
  if (b.className === 'taken') { state.asking = true; render() }
  link.send({ t: 'pick', id: b.dataset.id })
  $('names').querySelectorAll('button').forEach((x) => (x.disabled = true))
})
// 다음 차례 학생: 지금 쏘는 친구를 항목마다 잘함/다시로. 누를 때마다 큰 화면에 보낸다(차례가 넘어가면 마지막 값이 남는다)
function showCoach(m) {
  const v = m.items.map(() => true)
  $('coach').replaceChildren(...m.items.map((text, i) => {
    const row = document.createElement('div'); row.className = 'ci'
    const q = Object.assign(document.createElement('p'), { textContent: text })
    const pair = document.createElement('div')
    const mk = (label, good) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: good ? 'ok' : 're' })
      b.setAttribute('aria-pressed', String(v[i] === good))
      b.addEventListener('click', () => { v[i] = good; pair.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); link.send({ t: 'cv', v }) })
      return b
    }
    pair.append(mk('잘함', true), mk('다시', false))
    row.append(q, pair)
    return row
  }))
  go('coach', { coach: m })
}

function showMe(m) {
  $('meCoach').hidden = !m.coach; $('meCoach').textContent = m.coach ?? ''
  $('meHead').textContent = m.head; $('meBig').textContent = m.big; $('meSub').textContent = m.sub
  $('meChartBox').hidden = !m.days.length
  $('meChart').innerHTML = chartSvg(m.days)   // protocol이 날짜·숫자·난이도 글자만 통과시킨다
  $('meBests').replaceChildren(...m.bests.map((b) => {
    const d = document.createElement('div')
    d.append(b.k, Object.assign(document.createElement('b'), { textContent: b.v }), b.d)
    return d
  }))
  go('me')
}
$('notMe').addEventListener('click', () => {
  if (!link || center) return
  link.send({ t: 'unpick' })
  state.seat = null
  go('pick')
})
// 쏘다가 잘못 누르는 일이 잦아 두 번 눌러야 다시 맞춘다
let againTimer = 0
function askAgain(on) {
  clearTimeout(againTimer)
  $('again').classList.toggle('sure', on)
  $('again').textContent = on ? '한 번 더 누르면 다시 맞춰요' : '영점 다시'
  if (on) againTimer = setTimeout(() => askAgain(false), 2500)
}
$('again').addEventListener('click', () => {
  if (!$('again').classList.contains('sure')) return askAgain(true)
  askAgain(false); center = null; go('calib')
})

// 장전: 탄 두 발을 누르고, 위로 쓸어 올려 닫는다
function startAim(load) {
  clearTimeout(resultTimer)   // 늦게 온 결과의 타이머가 새 차례를 대기로 덮지 않게
  drag = null; aimSince = performance.now()
  for (const b of $('load').children) b.classList.remove('in')
  go('aim', { load: load ? { shells: 0, close: 0 } : null })
}
$('load').addEventListener('click', (e) => {
  const b = e.target.closest('button'), load = state.load
  if (!b || !load || b.classList.contains('in')) return
  b.style.setProperty('--y', $('load').querySelector('.in') ? '-38dvh' : '-29dvh')   // 아래 약실부터 채운다
  b.classList.add('in')
  setTimeout(() => { if (state.load !== load) return; load.shells++; sound?.load(); navigator.vibrate?.(20); render() }, 260)
})
$('app').addEventListener('pointerdown', (e) => {
  if (state.phase !== 'aim' || e.target.closest('button')) return
  if (state.load) { if (state.load.shells >= 2) drag = { y: e.clientY }; return }
  // 풀: 앞 클레이를 쏘던 손가락이 다음 풀까지 부르지 않게 잠깐 쉰다
  if (performance.now() - aimSince > 400) { link.send({ t: 'ready' }); navigator.vibrate?.(20) }
})
addEventListener('pointermove', (e) => {
  if (!drag || !state.load) return
  state.load.close = Math.max(0, Math.min(1, (drag.y - e.clientY) / (innerHeight * 0.3))); render()
})
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => {
  if (!drag || !state.load) return
  drag = null
  if (state.load.close > 0.45) { state.load = null; aimSince = performance.now(); sound?.pull(); navigator.vibrate?.([30, 30, 50]) } else state.load.close = 0
  render()
})

// 쏘는 동안은 화면 어디를 눌러도 발사
$('app').addEventListener('pointerdown', (e) => {
  if ((state.phase !== 'flying' && state.phase !== 'zero') || state.shotsLeft < 1) return
  e.preventDefault()
  link.send({ t: 'fire', seq: ++seq % 10000 })
  sound?.shot(); navigator.vibrate?.(150); buzz(4)
  $('app').classList.remove('flash'); void $('app').offsetWidth; $('app').classList.add('flash')
  $('gun').getAnimations().forEach((a) => a.cancel())
  $('gun').animate([{ transform: 'none' }, { transform: 'translateY(6dvh) scale(1.03)', offset: 0.18 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' })
  go(state.phase, { shotsLeft: state.shotsLeft - 1 })
})

// 카메라가 안 되는 폰: 주소를 직접 치고 큰 화면의 숫자 6자리를 넣는다
if (!code) {
  go('none', {}); $('mode').hidden = true; $('title').textContent = '방 번호 넣기'; $('body').textContent = '큰 화면 QR 옆의 숫자 6자리를 넣으세요.'
  const f = $('codeForm'), inp = $('codeIn')
  f.hidden = false
  inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 6) })
  f.addEventListener('submit', (e) => { e.preventDefault(); if (/^\d{6}$/.test(inp.value)) { location.hash = inp.value; location.reload() } else inp.focus() })
} else render()
