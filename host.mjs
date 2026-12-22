import qrcode from 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm'
import { screenGeometry, anglesToScreen, screenToAngles, createAimFilter } from './src/aim.mjs'
import { createRange } from './src/range.mjs'
import { hostLink } from './src/link.mjs'
import { sanitizeMessage } from './src/protocol.mjs'
import { createSound } from './src/sound.mjs'
import { parseSettings, LEVELS } from './src/settings.mjs'
import { fitZero, applyZero, zeroTargets, onScreenCm } from './src/zero.mjs'
import { sanitizeRoster, classesOf, studentsOf } from './src/roster.mjs'
import { sanitizeRecords, addRecords } from './src/records.mjs'
import { modeLabel, stageParams, createStageRun, evalDirections, EVAL_LEVEL } from './src/modes.mjs'
import { createSession } from './src/session.mjs'
import { openPanel, closePanel } from './src/host-panels.mjs'

const $ = (id) => document.getElementById(id)
const stage = $('stage'), hero = $('hero')
const local = new URLSearchParams(location.search).has('local')

// ---------- 저장 ----------
const KEYS = { settings: 'clayshot-settings-v2', roster: 'clayshot-roster-v1', records: 'clayshot-records-v1' }
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
let settings = parseSettings(localStorage.getItem(KEYS.settings))
let roster = sanitizeRoster(readJson(KEYS.roster))
let records = sanitizeRecords(readJson(KEYS.records))
function store(key, val) {
  try { localStorage.setItem(KEYS[key], JSON.stringify(val)); return true } catch {
    toast('저장하지 못했어요. 기록과 평가지에서 백업 파일을 저장하고 오래된 기록을 정리하세요.', 6000); return false
  }
}
let toastTimer = 0
function toast(text, ms = 3200) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms) }

// ---------- 사격장 ----------
const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
const [cams, bg, low, mid, high] = await Promise.all([fetch('assets/cams.json').then((r) => r.json()), load('assets/range-3.jpg'), load('assets/clay-low.png'), load('assets/clay-mid.png'), load('assets/clay-high.png')])
const range = createRange($('cv').getContext('2d'), cams['3'], { bg, clay: { low, mid, high } }, settings)
range.setShowAim(false)
let geo = screenGeometry(settings)
if (local) window.__range = range   // 개발용: 자동 점검 스크립트가 조준을 대신한다
let sound = null
const practiceOpts = () => { const { label, ...v } = LEVELS[settings.level]; return v }

function setSettings(next) {
  settings = next
  store('settings', settings)
  geo = screenGeometry(settings)
  renderHome()
}

// ---------- 첫 화면 ----------
let pick = { grade: null, cls: null }
function renderHome() {
  $('modeNow').textContent = modeLabel(settings)
  for (const b of $('menu').querySelectorAll('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === settings.mode && (!b.dataset.level || b.dataset.level === settings.level)))
  const cl = classesOf(roster), entry = $('entry')
  if (!cl.length) {
    entry.replaceChildren(Object.assign(document.createElement('p'), { className: 'empty', textContent: '수업 설정에서 반 명단을 먼저 넣어 주세요.' }))
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: '수업 설정 열기' })
    b.dataset.panel = 'setup'; entry.firstChild.append(b)
    return
  }
  const lc = settings.lastClass
  const g = cl.find((x) => x.grade === (pick.grade ?? lc?.grade)) ?? cl[0]
  pick = { grade: g.grade, cls: g.classes.includes(pick.cls ?? lc?.cls) ? (pick.cls ?? lc?.cls) : g.classes[0] }
  const tabs = document.createElement('div')
  tabs.className = 'tabs'
  if (cl.length > 1) {
    const gb = Object.assign(document.createElement('button'), { type: 'button', className: 'grade', textContent: `${g.grade}학년 ▾`, title: '눌러서 학년 바꾸기' })
    gb.addEventListener('click', () => { const next = cl[(cl.indexOf(g) + 1) % cl.length]; pick = { grade: next.grade, cls: next.classes[0] }; saveClass(); renderHome() })
    tabs.append(gb)
  }
  for (const c of g.classes) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: `${c}반` })
    b.setAttribute('aria-pressed', String(c === pick.cls))
    b.addEventListener('click', () => { pick.cls = c; saveClass(); renderHome() })
    tabs.append(b)
  }
  const enter = Object.assign(document.createElement('button'), { type: 'button', className: 'enterBtn', textContent: '사대 입장' })
  enter.addEventListener('click', enterLobby)
  entry.replaceChildren(tabs, enter)
}
function saveClass() { settings = { ...settings, lastClass: { ...pick } }; store('settings', settings) }

const menu = $('menu'), modeBtn = $('modeBtn')
const closeMenu = () => { menu.hidden = true; modeBtn.setAttribute('aria-expanded', 'false') }
modeBtn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; modeBtn.setAttribute('aria-expanded', String(!menu.hidden)) })
menu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]')
  if (!b) return
  setSettings({ ...settings, mode: b.dataset.mode, ...(b.dataset.level ? { level: b.dataset.level } : {}) })
  closeMenu(); modeBtn.focus()
})
document.addEventListener('click', (e) => {
  if (!menu.hidden && !menu.contains(e.target)) closeMenu()
  const p = e.target.closest('[data-panel]')
  if (p) openPanel(p.dataset.panel, panelCtx, p)
})
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); modeBtn.focus() } })
const panelCtx = {
  host: $('panelHost'),
  getSettings: () => settings, setSettings,
  getRoster: () => roster, setRoster: (l) => { roster = sanitizeRoster(l); return store('roster', roster) },
  getRecords: () => records, setRecords: (l) => { records = sanitizeRecords(l); return store('records', records) },
  grade: () => pick.grade, toast, onChange: renderHome,
}

// ---------- 연결 ----------
const signal = local ? (await import('./src/signal-local.mjs')).createLocalSignal() : (await import('./src/signal-firebase.mjs')).createFirebaseSignal()
let link = null, session = null, clsLabel = ''
const aimFilter = createAimFilter()
let lastRaw = { yaw: 0, pitch: 0 }, aimOwner = null, snapNext = true
const zeroFits = new Map(), bestGroup = new Map()
let zeroQueue = [], zeroing = null, game = null, pulling = false, lastResult = new Map()

const send = (sid, msg) => { const p = session?.peerOf(sid); if (p) link.send(p, msg) }
const padOf = (sid) => session.pads().find((p) => p.sid === sid)?.pad ?? null
const nameOf = (sid) => session.pads().find((p) => p.sid === sid)?.name ?? ''

function sendRoster(peerId) {
  const list = studentsOf(roster, pick.grade, pick.cls).map((s) => {
    const owner = session.peerOf(s.id)
    return { id: s.id, label: `${s.no}번 ${s.name}`.slice(0, 30), taken: !!owner && owner !== peerId }
  })
  link.send(peerId, { t: 'roster', cls: clsLabel, list })
}
function sendSeat(peerId) {
  const st = session.studentOf(peerId)
  if (!st) return sendRoster(peerId)
  const cur = session.isCurrent(st.id)
  link.send(peerId, { t: 'seat', name: st.name, squad: st.squad, pad: cur ? padOf(st.id) : null, turn: cur, note: cur ? '' : `지금 ${session.current()}조가 쏘고 있어요. 기다려요.` })
}

function onMessage(id, raw) {
  const m = sanitizeMessage(raw)
  if (!m || !session) return
  if (m.t === 'pong') return meterPong(m.id)
  if (m.t === 'pick') {
    const r = session.pick(id, m.id)
    r.ok ? sendSeat(id) : sendRoster(id)
    return renderLobby()
  }
  const sid = session.studentOf(id)?.id
  if (!sid) return
  if (m.t === 'aim') {
    if (sid !== aimOwner) return
    lastRaw = aimFilter.feed(m, performance.now())
    const at = anglesToScreen(toScreenAngles(sid, lastRaw), geo)
    if (snapNext) { snapNext = false; range.setAim(at) } else range.steerAim(at)
  } else if (m.t === 'calib') {
    if (!session.isCurrent(sid)) return
    if (game && settings.mode === 'zero') {
      // 영점사격 모드는 차례마다 영점을 쏘니 따로 맞출 필요가 없다
      session.setZeroing(sid, false)
      if (sid === game.active) startZero(sid)
      else { send(sid, { t: 'state', phase: 'wait' }); if (!game.active && !zeroing) nextTurn() }
      return renderCard()
    }
    if (game && sid === game.active && range.flying()) game.voidClay = true   // 쏘던 중 다시 연결됨: 그 클레이는 무효
    enqueueZero(sid)
  } else if (m.t === 'fire') {
    if (zeroing?.sid === sid) zeroShot()
    else if (game && sid === game.active && range.flying()) {
      game.shotsThisClay++
      const r = range.fire()
      if (r && !r.hit) game.lastMiss = r.missM
    }
  } else if (m.t === 'ready' && game && sid === game.active && !zeroing && !game.busy && session.statusOf(sid) === 'ready' && settings.mode !== 'zero') callFor(sid)
}

// 새로고침·화면 꺼짐으로 다시 붙은 학생: 폰이 영점을 잃었으니 다시 맞출 때까지 차례에서 뺀다
function rejoined(sid) {
  const s = session.statusOf(sid)
  if (!session.isCurrent(sid) || !s || s === 'done') return
  zeroQueue = zeroQueue.filter((x) => x !== sid)
  if (zeroing?.sid === sid) cancelZero()
  session.setZeroing(sid, true); zeroFits.delete(sid)
  if (game?.active === sid) {
    if (range.flying()) game.voidClay = true
    else { endTurn(); nextTurn() }
  }
  renderLobby(); renderCard()
}
function endTurn() { game.active = null; game.turnOpen = false; aimOwner = null; range.setShowAim(false) }
function cancelZero() {
  if (!zeroing) return
  zeroing = null; range.setZeroView(null); aimOwner = game?.active ?? null
}

// ---------- 영점: 큰 화면 하나라 한 명씩 차례로 ----------
function toScreenAngles(sid, a) {
  const z = zeroFits.get(sid)
  if (z) return applyZero(z, a)
  const h = screenToAngles(range.holdPoint(), geo)
  return { yaw: a.yaw + h.yaw, pitch: a.pitch + h.pitch }
}
const uvToPx = ({ u, v }) => ({ px: ((u + 1) / 2) * 1920, py: ((1 - v) / 2) * 1080 })
function enqueueZero(sid) {
  if ((game && !game.per.has(sid)) || session.statusOf(sid) === 'done') return send(sid, { t: 'state', phase: 'wait' })
  session.setZeroing(sid, true)
  zeroFits.delete(sid)
  if (zeroing?.sid === sid) return startZero(sid)
  if (!zeroQueue.includes(sid)) zeroQueue.push(sid)
  if (zeroQueue[0] !== sid || zeroing) send(sid, { t: 'state', phase: 'wait' })
  pumpZero(); renderLobby()
}
function pumpZero() {
  if (zeroing || !zeroQueue.length || (game && (range.flying() || pulling || game.busy))) return
  startZero(zeroQueue.shift())
}
function startZero(sid) {
  const targets = zeroTargets(range.holdPoint())
  zeroing = { sid, i: 0, targets, samples: [], marks: [] }
  aimOwner = sid; aimFilter.reset(); snapNext = true
  range.setZeroView({ targets: targets.map(uvToPx), current: 0, marks: [] })
  callout(`${padOf(sid)}번 사대 ${nameOf(sid)} 영점사격`, '', 2400)
  send(sid, { t: 'state', phase: 'zero' })
  renderLobby()
}
function zeroShot() {
  const z = zeroing
  if (z.i >= 3) return   // 결과를 보여 주는 동안 더 쏜 것
  const t = screenToAngles(z.targets[z.i], geo), hitAt = toScreenAngles(z.sid, lastRaw)
  z.samples.push({ a: { ...lastRaw }, t })
  z.marks.push(uvToPx(anglesToScreen(hitAt, geo)))
  callout(`${Math.round(onScreenCm(geo, t, hitAt))}cm`, '', 900)
  z.i++
  range.setZeroView({ targets: z.targets.map(uvToPx), current: z.i < 3 ? z.i : -1, marks: z.marks })
  if (z.i < 3) return
  const fit = fitZero(z.samples, geo), cm = Math.round(fit.groupCm)
  if (fit.ok) {
    zeroFits.set(z.sid, fit)
    bestGroup.set(z.sid, Math.min(bestGroup.get(z.sid) ?? Infinity, cm))
    callout(`영점 완료, 탄착군 ${cm}cm`, 'hit', 2400)
  } else callout(Number.isFinite(cm) ? `탄착이 ${cm}cm로 흩어졌어요. 영점 다시` : '영점 다시', '', 2400)
  setTimeout(() => {
    if (zeroing !== z) return   // 그 사이 취소됨(학생 빼기, 다음 조, 처음으로)
    zeroing = null; aimOwner = game?.active ?? null; range.setZeroView(null)
    if (game && settings.mode === 'zero') return finishZeroRound(z.sid, fit.ok)
    if (fit.ok) { session.setZeroing(z.sid, false); send(z.sid, { t: 'state', phase: 'wait' }) }
    else send(z.sid, { t: 'state', phase: 'calib' })
    renderLobby()
    if (game) nextTurn(); else pumpZero()
  }, 2400)
}

// ---------- 사대 입장 ----------
function enterLobby() {
  if (!pick.grade) return
  sound ||= createSound(); sound.unlock()
  document.documentElement.requestFullscreen?.().catch(() => {})
  closeMenu(); closePanel()
  const list = studentsOf(roster, pick.grade, pick.cls)
  session = createSession({ students: list })
  clsLabel = `${pick.grade}학년 ${pick.cls}반`
  zeroFits.clear(); bestGroup.clear(); zeroQueue = []; zeroing = null; game = null; lastResult = new Map()
  const code = String(Math.floor(100000 + Math.random() * 900000))
  const phoneUrl = new URL(`phone.html${local ? '?local' : ''}#${code}`, location.href).href
  const qr = qrcode(0, 'M'); qr.addData(phoneUrl); qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
  $('qr').innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="핸드폰 접속 QR"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`
  $('code').textContent = code
  $('modeNote').textContent = `${clsLabel}, ${modeLabel(settings)} 모드`
  link = hostLink({ code, signal, onPeer: (id) => { const st = session.studentOf(id); if (!st) return sendRoster(id); rejoined(st.id); sendSeat(id) }, onMessage })
  if (local) window.__host = { code, session: () => session, game: () => game }
  range.setOptions(practiceOpts())
  // 큰 클레이가 돌며 작아져 트랩하우스 안으로 들어가고, 그 자리에 사격장이 열린다
  const s = stage.getBoundingClientRect(), h = hero.getBoundingClientRect()
  const dx = s.left + s.width * 0.5 - (h.left + h.width / 2), dy = s.top + s.height * 0.355 - (h.top + h.height / 2)
  hero.animate([
    { transform: 'translate(-50%, 0) rotate(-6deg) scale(1)', opacity: 1 },
    { transform: `translate(calc(-50% + ${dx * 0.6}px), ${dy * 0.35}px) rotate(-30deg) scale(.45)`, opacity: 1, offset: 0.55 },
    { transform: `translate(calc(-50% + ${dx}px), ${dy}px) rotate(-60deg) scale(.04)`, opacity: 0 },
  ], { duration: 1300, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' })
  stage.dataset.s = 'lobby'
  renderLobby()
}
$('back').addEventListener('click', () => {
  if (game && !confirm('사격 중이에요. 처음으로 가면 이 조의 기록은 저장되지 않아요. 갈까요?')) return
  game = null; zeroing = null; zeroQueue = []; range.setZeroView(null); range.setShowAim(false)
  link?.close(); link = null; session = null
  hero.getAnimations().forEach((a) => a.cancel())
  stage.dataset.s = 'home'
  renderHome()
})

function renderLobby() {
  if (!session) return
  stage.classList.toggle('zeroing', !!zeroing)
  const pads = session.pads()
  $('count').textContent = `${clsLabel} ${session.total()}명 중 ${session.joinedCount()}명 들어왔어요`
  $('squad').textContent = `지금 ${session.current()}조`
  const many = session.squads().length > 1
  $('nextBtn').hidden = !many
  $('nextBtn').textContent = `다음: ${session.nextLabel()}조`
  $('nextBtn').disabled = !!game
  $('startBtn').disabled = !!game || !session.canStart() || !!zeroing
  const busy = pads.filter((p) => p.status === 'zeroing').map((p) => p.name)
  $('waitNote').textContent = busy.length ? `${busy.join(', ')} 영점 맞추는 중` : ''
  $('pads').style.gridTemplateColumns = `repeat(${Math.max(5, pads.length)}, 1fr)`
  $('pads').replaceChildren(...pads.map((p) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'pad' + (p.status === 'empty' ? ' off' : ' in') + (p.status === 'zeroing' ? ' busy' : '')
    const st = { empty: '안 들어옴', zeroing: zeroing?.sid === p.sid ? '영점사격 중' : '영점 맞추는 중', ready: '영점 준비됨', done: lastResult.get(p.sid) ?? '다 쐈어요' }[p.status]
    b.append(Object.assign(document.createElement('div'), { className: 'no', textContent: p.pad }), Object.assign(document.createElement('div'), { className: 'nm', textContent: p.name }), Object.assign(document.createElement('div'), { className: 'st2', textContent: st }))
    if (p.sid) {
      b.title = '눌러서 사대에서 빼기'
      b.addEventListener('click', () => {
        if (game || !confirm(`${p.name}을(를) 사대에서 뺄까요? 핸드폰에 명단이 다시 떠요.`)) return
        const peer = session.peerOf(p.sid)
        zeroQueue = zeroQueue.filter((x) => x !== p.sid)
        if (zeroing?.sid === p.sid) cancelZero()
        session.unpick(p.sid)
        pumpZero()
        if (peer) sendRoster(peer)
        renderLobby()
      })
    } else b.disabled = true
    return b
  }))
}

$('nextBtn').addEventListener('click', () => {
  if (game) return
  cancelZero()
  session.next()
  zeroQueue = []; zeroFits.clear(); lastResult = new Map()
  for (const s of studentsOf(roster, pick.grade, pick.cls)) { const p = session.peerOf(s.id); if (p) sendSeat(p) }
  renderLobby()
})
$('startBtn').addEventListener('click', startGame)

// ---------- 교대 사격 ----------
function startGame() {
  if (game || !session.canStart() || zeroing) return
  const order = session.turnOrder()
  const per = new Map(order.map((sid) => [sid, { clays: 0, hits: 0, first: 0, res: [], rounds: 0, run: createStageRun(), dirs: evalDirections(settings.shots, Math.random) }]))
  game = { order, per, idx: -1, active: null, shotsThisClay: 0, voidClay: false, busy: true, lastMiss: null }
  const [a, ...rest] = modeLabel(settings).split(' ')
  $('pillMode').replaceChildren(a, ...(rest.length ? [Object.assign(document.createElement('span'), { textContent: rest.join(' ') })] : []))
  for (const sid of order) send(sid, { t: 'state', phase: 'wait' })
  stage.dataset.s = 'game'
  renderCard()
  setTimeout(() => { if (!game) return; game.busy = false; nextTurn() }, 1400)
}

function nextTurn() {
  if (!game || zeroing || game.busy) return
  if (zeroQueue.length) return pumpZero()
  if (game.turnOpen && session.statusOf(game.active) === 'ready') return beginTurn(game.active)
  if (game.turnOpen) endTurn()
  const { order } = game
  for (let k = 1; k <= order.length; k++) {
    const i = (game.idx + k) % order.length, sid = order[i]
    if (session.statusOf(sid) !== 'ready') continue
    game.idx = i
    return beginTurn(sid)
  }
  if (order.every((sid) => session.statusOf(sid) === 'done' || session.statusOf(sid) === null)) return finishSquad()
  const waiting = order.filter((sid) => session.statusOf(sid) === 'zeroing').map(nameOf)
  $('pillTurn').textContent = `${waiting.join(', ')} 영점 기다리는 중. 이름을 누르면 건너뛰어요`
}

function beginTurn(sid) {
  const p = game.per.get(sid)
  game.active = sid; game.turnOpen = true; game.shotsThisClay = 0; game.voidClay = false; game.lastMiss = null
  aimOwner = sid; aimFilter.reset(); snapNext = true
  range.setOptions(settings.mode === 'eval' ? EVAL_LEVEL : settings.mode === 'stage' ? stageParams(p.run.state().stage) : practiceOpts())
  // 영점을 다시 맞춰야 하는 학생 폰은 그대로 둔다(대기로 바꾸면 영점을 못 맞춘다)
  for (const o of game.order) if (o !== sid && ['ready', 'done'].includes(session.statusOf(o))) send(o, { t: 'state', phase: 'wait' })
  $('pillTurn').textContent = `${padOf(sid)}번 사대 차례`
  renderCard()
  if (settings.mode === 'zero') { range.setShowAim(false); return startZero(sid) }
  range.setShowAim(true)
  callout(`${padOf(sid)}번 ${nameOf(sid)}`, '', 1500)
  send(sid, { t: 'state', phase: 'aim' })
}

function callFor(sid) {
  if (range.flying() || pulling) return
  if (settings.holdCheck && !range.nearHold()) {
    callout('트랩하우스 위에 대고 멈추세요', '', 1600)
    return send(sid, { t: 'state', phase: 'aim' })
  }
  // 배우는 단계라 견착 뒤 준비할 틈을 준다. 대기 시간을 ±0.35초 흔들어 타이밍을 외워 미리 쏘지 못하게
  pulling = true
  callout('풀!', '', 1200); sound?.pull()
  send(sid, { t: 'state', phase: 'pull' })
  const p = game.per.get(sid)
  const dir = settings.mode === 'eval' ? p.dirs[p.clays] : ['left', 'center', 'right'][Math.floor(Math.random() * 3)]
  setTimeout(() => {
    pulling = false
    if (!game || game.active !== sid || range.flying() || zeroing || session.statusOf(sid) !== 'ready') return
    range.launch(dir, Math.random, performance.now())
    sound?.toss()
    send(sid, { t: 'state', phase: 'flying' })
  }, Math.max(0, settings.pullDelay + (Math.random() - 0.5) * 0.7) * 1000)
}

range.onResolve((r) => {
  if (!game?.active || zeroing) return
  const sid = game.active, p = game.per.get(sid)
  game.busy = true; game.turnOpen = false
  if (game.voidClay) {
    callout('연결이 끊겨 이 클레이는 무효예요', '', 1800)
  } else {
    const first = r.hit && game.shotsThisClay === 1
    p.clays++; p.res.push(r.hit)
    if (r.hit) { p.hits++; if (first) p.first++ }
    if (settings.mode === 'stage') {
      const before = p.run.state().stage, st = p.run.shot(r.hit, first)
      if (st.done) session.setDone(sid)
      else if (st.stage > before) setTimeout(() => callout(`${st.stage}단계로`, 'hit', 1500), 1300)
    } else if (p.clays >= settings.shots) session.setDone(sid)
    if (r.hit) {
      sound?.smash(r.smoke)
      stage.classList.remove('shake', 'shake-big'); void stage.offsetWidth; stage.classList.add(r.smoke ? 'shake-big' : 'shake')
      callout(r.smoke ? '스모크볼' : '명중', 'hit', 1300)
    } else if (settings.mode === 'practice' && Number.isFinite(game.lastMiss) && game.lastMiss < 0.6) callout(`아깝다, ${Math.round(game.lastMiss * 100)}cm`, '', 1300)
    else callout('실중', '', 1300)
    send(sid, { t: 'result', seq: (p.clays + p.rounds) % 10000, hit: r.hit, smoke: r.smoke })
  }
  game.voidClay = false
  renderCard()
  setTimeout(() => { if (!game) return; game.busy = false; nextTurn() }, 1700)
})

function finishZeroRound(sid, ok) {
  session.setZeroing(sid, false)
  game.turnOpen = false
  const p = game.per.get(sid)
  p.rounds++; p.res.push(ok)
  if (ok) p.hits++
  if (p.rounds >= 3) session.setDone(sid)
  send(sid, { t: 'state', phase: 'wait' })
  renderCard()
  nextTurn()
}

function finishSquad() {
  const at = Date.now(), list = studentsOf(roster, pick.grade, pick.cls)
  const recs = game.order.map((sid) => {
    const s = list.find((x) => x.id === sid), p = game.per.get(sid)
    const g = bestGroup.get(sid)
    lastResult.set(sid, settings.mode === 'zero' ? `최고 탄착군 ${Number.isFinite(g) ? g + 'cm' : '-'}` : settings.mode === 'stage' ? `${p.run.state().stage}단계 ${p.run.state().score}점` : `${p.hits} / ${p.clays} 명중`)
    return {
      at, sid, grade: s.grade, cls: s.cls, no: s.no, name: s.name, squad: s.squad, mode: settings.mode,
      level: settings.mode === 'practice' ? settings.level : settings.mode,
      clays: settings.mode === 'zero' ? 0 : p.clays, hits: p.hits, first: p.first,
      score: settings.mode === 'stage' ? p.run.state().score : p.hits,
      group: settings.mode === 'zero' && Number.isFinite(g) ? g : null,
    }
  })
  records = addRecords(records, recs)
  const saved = store('records', records)
  for (const sid of game.order) send(sid, { t: 'state', phase: 'wait' })
  // 경기 중 들어온 학생은 이제 사대에서 영점
  for (const p of session.pads()) if (p.status === 'zeroing' && !game.per.has(p.sid)) send(p.sid, { t: 'state', phase: 'calib' })
  game = null; aimOwner = null
  range.setShowAim(false)
  const s = session
  setTimeout(() => {
    if (session !== s || game) return
    stage.dataset.s = 'lobby'
    renderLobby()
    if (saved) toast(`${session.current()}조 끝. 기록을 저장했어요.`)
  }, 2500)
}

// ---------- 화면 조각 ----------
let callTimer = 0
function callout(text, kind = '', ms = 0) {
  const c = $('call')
  c.textContent = text; c.className = 'call ' + kind; c.hidden = !text
  void c.offsetWidth; c.classList.add('show')
  clearTimeout(callTimer)
  if (ms) callTimer = setTimeout(() => (c.hidden = true), ms)
}

function renderCard() {
  if (!game) return
  const card = $('card')
  card.style.gridTemplateColumns = `repeat(${Math.max(5, game.order.length)}, 1fr) 13cqw`
  const cells = game.order.map((sid) => {
    const p = game.per.get(sid), st = document.createElement('div')
    st.className = 'st' + (sid === game.active ? ' now' : '') + (session.statusOf(sid) === 'done' ? ' fin' : '')
    st.dataset.sid = sid
    if (session.statusOf(sid) !== 'done') st.title = '눌러서 이 학생 차례 끝내기'
    const who = document.createElement('div'); who.className = 'who'
    who.append(Object.assign(document.createElement('b'), { textContent: padOf(sid) }), nameOf(sid), Object.assign(document.createElement('small'), { textContent: settings.mode === 'stage' ? p.run.state().score : p.hits }))
    const boxes = document.createElement('div'); boxes.className = 'boxes'
    const res = p.res.slice(-10)
    for (let i = 0; i < 10; i++) { const x = document.createElement('i'); if (i < res.length) x.className = res[i] ? 'o' : 'x'; boxes.append(x) }
    st.append(who, boxes)
    return st
  })
  for (let i = game.order.length; i < 5; i++) cells.push(Object.assign(document.createElement('div'), { className: 'st' }))
  const tot = document.createElement('div'); tot.className = 'tot'
  const a = game.active && game.per.get(game.active)
  const n = document.createElement('div'); n.className = 'n'
  const t = document.createElement('div'); t.className = 't'
  if (a && settings.mode === 'stage') { n.append(String(a.run.state().score), Object.assign(document.createElement('small'), { textContent: '점' })); t.textContent = `${nameOf(game.active)} ${a.run.state().stage}단계` }
  else if (a && settings.mode === 'zero') { const g = bestGroup.get(game.active); n.append(Number.isFinite(g) ? String(g) : '-', Object.assign(document.createElement('small'), { textContent: 'cm' })); t.textContent = `${nameOf(game.active)} 최고 탄착군` }
  else if (a) { n.append(String(a.hits), Object.assign(document.createElement('small'), { textContent: ` / ${a.clays}` })); t.textContent = nameOf(game.active) }
  tot.append(n, t)
  card.replaceChildren(...cells, tot)
}

$('card').addEventListener('click', (e) => {
  const sid = e.target.closest('[data-sid]')?.dataset.sid
  const s = sid && session?.statusOf(sid)
  if (!game || !s || s === 'done' || !confirm(`${nameOf(sid)} 차례를 여기서 끝낼까요? 지금까지 쏜 기록만 남아요.`)) return
  zeroQueue = zeroQueue.filter((x) => x !== sid)
  if (zeroing?.sid === sid) cancelZero()
  session.setDone(sid)
  send(sid, { t: 'state', phase: 'wait' })
  if (game.active === sid && range.flying()) game.voidClay = true
  else { if (game.active === sid) endTurn(); if (!game.busy && !zeroing) nextTurn() }
  renderCard()
})

// ---------- 연결 확인(개발용) ----------
let pingId = 0
const pingSent = new Map(), rtts = []
function meterPong(id) {
  if (!pingSent.has(id)) return
  rtts.push(performance.now() - pingSent.get(id)); if (rtts.length > 10) rtts.shift()
  const med = [...rtts].sort((a, b) => a - b)[Math.floor(rtts.length / 2)]
  $('meter').textContent = `${link?.modeOf(session.peerOf(aimOwner ?? '')) === 'direct' ? '직접' : '중계'} ${Math.round(med)}ms`
}
if (local) $('meter').hidden = false
setInterval(() => {
  const peer = aimOwner && session?.peerOf(aimOwner)
  if (!peer || !link) return
  pingId = (pingId + 1) % 10000
  pingSent.set(pingId, performance.now())
  link.send(peer, { t: 'ping', id: pingId })
}, 1000)

renderHome()
// 한 프레임에서 오류가 나도 수업 중 화면이 멈추지 않게 다음 프레임을 먼저 예약한다
const frame = (t) => { requestAnimationFrame(frame); range.tick(t) }
requestAnimationFrame(frame)
