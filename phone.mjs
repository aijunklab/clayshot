import { forwardFromOrientation, aimAngles } from './src/aim.mjs'
import { createGesture } from './src/gesture.mjs'
import { phoneLink } from './src/link.mjs'
import { sanitizeMessage } from './src/protocol.mjs'
import { phoneView } from './src/phone-view.mjs'
import { createSound } from './src/sound.mjs'

const $ = (id) => document.getElementById(id)
const code = location.hash.slice(1)
const local = new URLSearchParams(location.search).has('local')
const peerId = sessionStorage.peerId ||= Math.random().toString(36).slice(2, 12)

const state = { phase: 'perm', shotsLeft: 2, result: null }
let forward = null, center = null, seq = 0, sound = null, lastAimAt = 0, resultTimer = 0
const gesture = createGesture()

function render() {
  const v = phoneView(state)
  $('app').dataset.phase = state.phase
  $('app').classList.toggle('hit', !!state.result?.hit)
  $('title').textContent = v.title
  $('body').textContent = v.body
  $('action').hidden = !v.button
  $('action').textContent = v.button || ''
  $('again').hidden = state.phase !== 'aim'
  $('steps').hidden = state.phase !== 'aim'
  $('shells').hidden = state.phase !== 'flying'
  ;[...$('shells').children].forEach((el, i) => el.classList.toggle('spent', i >= state.shotsLeft))
}
const go = (phase, extra = {}) => { Object.assign(state, { phase }, extra); render() }

const signal = local ? (await import('./src/signal-local.mjs')).createLocalSignal() : (await import('./src/signal-firebase.mjs')).createFirebaseSignal()
const link = phoneLink({
  code, peerId, signal,
  onMode: (m) => { $('mode').className = `mode ${m}`; $('mode').textContent = m === 'direct' ? '직접 연결' : '중계 연결' },
  onMessage(raw) {
    const m = sanitizeMessage(raw)
    if (!m) return
    if (m.t === 'ping') link.send({ t: 'pong', id: m.id })
    else if (m.t === 'state' && m.phase === 'aim') { gesture.reset(); go('aim') }   // 자세가 틀려 콜이 안 됐다: 다시 준비 동작
    else if (m.t === 'state' && m.phase === 'pull') go('pull', { result: null })
    else if (m.t === 'state' && m.phase === 'flying') go('flying', { shotsLeft: 2, result: null })
    else if (m.t === 'result') {
      if (m.hit) navigator.vibrate?.([30, 40, 80])
      go('result', { result: m })
      clearTimeout(resultTimer)
      resultTimer = setTimeout(() => { gesture.reset(); go('aim') }, 1500)
    }
  },
})

function onOrientation(e) {
  if (e.alpha == null) return
  forward = forwardFromOrientation(e.alpha, e.beta, e.gamma)
  if (state.phase === 'nosensor') go('calib')   // 첫 값이 늦게 오는 안드로이드: 늦게라도 오면 이어서 쓴다
  if (!center) return
  const now = performance.now()
  if (now - lastAimAt >= 33) { lastAimAt = now; link.send({ t: 'aim', ...aimAngles(forward, center) }) }
  if (state.phase === 'aim' && gesture.feed(forward, center, now) === 'ready') link.send({ t: 'ready' })
}

const keepAwake = () => navigator.wakeLock?.request('screen').catch(() => {})
// 화면이 꺼졌다 켜지면 화면 켜짐 유지가 풀린다
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && keepAwake())

async function turnOnSensor() {
  sound = createSound(); sound.unlock()
  try {
    if (typeof DeviceOrientationEvent?.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return go('nosensor')
  } catch { return go('nosensor') }
  addEventListener('deviceorientation', onOrientation)
  keepAwake()
  setTimeout(() => go(forward ? 'calib' : 'nosensor'), 2000)
}

$('action').addEventListener('click', () => {
  if (state.phase === 'perm') turnOnSensor()
  else if (state.phase === 'calib' && forward) { center = forward; link.send({ t: 'calib' }); gesture.reset(); go('aim') }
  else if (state.phase === 'aim') link.send({ t: 'ready' })
})
$('again').addEventListener('click', () => { center = null; go('calib') })

// 쏘는 동안은 화면 어디를 눌러도 발사
$('app').addEventListener('pointerdown', (e) => {
  if (state.phase !== 'flying' || state.shotsLeft < 1) return
  e.preventDefault()
  link.send({ t: 'fire', seq: ++seq % 10000 })
  sound?.shot(); navigator.vibrate?.(60)
  $('app').classList.remove('flash'); void $('app').offsetWidth; $('app').classList.add('flash')
  go('flying', { shotsLeft: state.shotsLeft - 1 })
})

if (!code) go('none', {}), ($('title').textContent = '방 코드가 없어요'), ($('body').textContent = '큰 화면의 QR을 다시 찍어 주세요.')
else render()
