import qrcode from 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm'
import { screenGeometry, anglesToScreen, screenToAngles, createAimFilter, gunPose } from './src/aim.mjs'
import { createRange } from './src/range.mjs'
import { hostLink } from './src/link.mjs'
import { sanitizeMessage } from './src/protocol.mjs'
import { createSound } from './src/sound.mjs'
import { createHomeFx } from './src/home-fx.mjs'
import { createBlast, loadSheet } from './src/blast.mjs'
import { parseSettings, sanitizeSettings, LEVELS } from './src/settings.mjs'
import { fitZero, applyZero, recenterYaw, zeroTargets, onScreenCm } from './src/zero.mjs'
import { sanitizeRoster, classesOf, studentsOf } from './src/roster.mjs'
import { sanitizeRecords, addRecords } from './src/records.mjs'
import { modeLabel, stageParams, stagePass, stageBonus, createStageRun, evalDirections, EVAL_LEVEL, STAGE } from './src/modes.mjs'
import { createSession } from './src/session.mjs'
import { openPanel, closePanel, saveBackup } from './src/host-panels.mjs'
import { growthOf, prevDayRate, comboOf } from './src/growth.mjs'
import { MISS_SHORT, MISS_TIP } from './src/phone-view.mjs'
import { createSky, tintedBg, pickWeather } from './src/sky.mjs'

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
const range = createRange($('cv').getContext('2d'), cams['3'], { bg, clay: { low, mid, high }, blast: createBlast('assets/muzzle-first.webp'), dust: createBlast('assets/clay-dust.webp'), shards: loadSheet('assets/clay-shards.webp') }, settings)
const sky = createSky(1920, 1080), tinted = new Map()
range.setLayer(sky.draw)
// 사대에 들어갈 때 날씨를 정한다. 평가는 반마다 같은 조건이어야 해서 늘 맑음
function applyWeather() {
  const w = settings.mode === 'eval' ? '맑음' : pickWeather(settings.weather)
  if (!tinted.has(w)) tinted.set(w, tintedBg(bg, w))
  sky.setWeather(w); range.setBg(tinted.get(w))
  // Blender로 따로 렌더한 날씨 배경: 고른 날씨만 그때 받는다(받는 동안은 색 보정 배경)
  const file = RENDERED[w]
  // 16:9 바깥 양옆 여백도 같은 날씨로
  document.body.style.setProperty('--side', `url(${file || 'assets/range-3.jpg'})`)
  if (file && !tinted.get(w).rendered) load(file).then((img) => { img.rendered = true; tinted.set(w, img); if (sky.weather() === w) range.setBg(img) }).catch(() => {})
}
const RENDERED = { 해질녘: 'assets/range-dusk.jpg', 비: 'assets/range-rain.jpg', 눈: 'assets/range-snow.jpg', 야간: 'assets/range-night.jpg' }
range.setShowAim(false)
let geo = screenGeometry(settings)
if (local) window.__range = range   // 개발용: 자동 점검 스크립트가 조준을 대신한다
let sound = null
const homeFx = createHomeFx({ stage, hero, floor: $('floor'), shooter: $('shooter'), muzzle: $('muzzle'), canvas: $('homeFx'), letters: [...document.querySelectorAll('.title span')], sound: () => sound })
// 제목이 기본 글씨체로 번쩍하지 않게 글씨체까지 기다린다. 인터넷이 느려도 1.5초면 연다
Promise.race([Promise.allSettled([hero.decode(), document.fonts.ready]), new Promise((r) => setTimeout(r, 1500))]).then(() => { stage.classList.remove('pre'); if (stage.dataset.s === 'home') homeFx.arrive(420) })
$('shooter').addEventListener('click', () => { sound ||= createSound(); sound.unlock(); homeFx.shoot() })
const practiceOpts = () => { const { label, ...v } = LEVELS[settings.mode === 'team' || settings.mode === 'duel' ? 'normal' : settings.level]; return v }   // 대결은 모두 같은 조건(보통)

function setSettings(next) {
  settings = next
  store('settings', settings)
  geo = screenGeometry(settings)
  renderHome()
}

// ---------- 첫 화면 ----------
let pick = { grade: null, cls: null }
const chipVal = (v) => (/^\d+$/.test(v) ? Number(v) : v)   // 횟수 칩은 숫자, 날씨 칩은 글자
function renderHome() {
  $('modeNow').textContent = modeLabel(settings) + (settings.mode === 'practice' ? ` ${settings.shots}개` : settings.mode === 'eval' ? ` ${settings.evalRounds}라운드 × ${settings.evalClays}개` : settings.mode === 'team' ? ` ${settings.teamClays}개` : settings.mode === 'duel' ? ` ${settings.duelClays}개` : '') + (settings.weather !== '맑음' && settings.mode !== 'eval' ? ` · ${settings.weather}` : '')
  for (const o of $('menu').querySelectorAll('[data-show]')) o.hidden = o.dataset.show !== settings.mode
  for (const c of $('menu').querySelectorAll('[data-v]')) c.setAttribute('aria-pressed', String(settings[c.parentNode.dataset.set] === chipVal(c.dataset.v)))
  for (const b of $('menu').querySelectorAll('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === settings.mode && (!b.dataset.level || b.dataset.level === settings.level)))
  // 백업 안 한 기록이 있으면 첫 화면에서 알린다(기록은 이 컴퓨터에만 있다)
  const bkAt = Number(localStorage.getItem('clayshot-backup-at')) || 0, fresh = records.filter((r) => r.at > bkAt).length
  $('bk').hidden = !fresh
  $('bkText').textContent = `백업 안 한 기록 ${fresh}건. 이 컴퓨터에만 있어요`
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
  // 반이 많아도 첫 화면 길이가 같도록 버튼 하나로 두고, 누르면 학년별 반 번호판이 위로 펼쳐진다
  const mk = (tag, props) => Object.assign(document.createElement(tag), props)
  const clsBtn = mk('button', { type: 'button', className: 'clsBtn', id: 'clsBtn', textContent: `${pick.grade}학년 ${pick.cls}반 ▾` })
  const clsMenu = mk('div', { className: 'clsMenu', id: 'clsMenu', hidden: true })
  clsBtn.setAttribute('aria-expanded', 'false'); clsBtn.setAttribute('aria-controls', 'clsMenu')
  clsBtn.addEventListener('click', () => { clsMenu.hidden = !clsMenu.hidden; clsBtn.setAttribute('aria-expanded', String(!clsMenu.hidden)) })
  for (const { grade, classes } of cl) {
    const row = mk('div', {})
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', `${grade}학년`)
    row.append(mk('span', { textContent: `${grade}학년` }))
    for (const c of classes) {
      const b = mk('button', { type: 'button', textContent: `${c}반` })
      b.setAttribute('aria-pressed', String(grade === pick.grade && c === pick.cls))
      b.addEventListener('click', () => { pick = { grade, cls: c }; saveClass(); renderHome(); $('clsBtn').focus() })
      row.append(b)
    }
    clsMenu.append(row)
  }
  const enter = Object.assign(document.createElement('button'), { type: 'button', className: 'enterBtn', textContent: '사대 입장' })
  enter.addEventListener('click', enterLobby)
  entry.replaceChildren(clsBtn, clsMenu, enter)
}
function closeClsMenu() { if ($('clsMenu')) { $('clsMenu').hidden = true; $('clsBtn').setAttribute('aria-expanded', 'false') } }
function saveClass() { settings = { ...settings, lastClass: { ...pick } }; store('settings', settings) }

const menu = $('menu'), modeBtn = $('modeBtn')
const closeMenu = () => { menu.hidden = true; modeBtn.setAttribute('aria-expanded', 'false') }
modeBtn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; modeBtn.setAttribute('aria-expanded', String(!menu.hidden)) })
// 연습·평가는 고르면 바로 아래에 횟수 칸이 펼쳐진다. 메뉴는 바깥을 누르면 닫힌다
for (const c of menu.querySelectorAll('.chips')) c.replaceChildren(...c.dataset.opts.split(',').map((v) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', textContent: v + c.dataset.unit })
  b.dataset.v = v
  return b
}))
menu.addEventListener('click', (e) => {
  const c = e.target.closest('[data-v]')
  if (c) return setSettings(sanitizeSettings({ ...settings, [c.parentNode.dataset.set]: chipVal(c.dataset.v) }))
  const b = e.target.closest('[data-mode]')
  if (!b) return
  setSettings({ ...settings, mode: b.dataset.mode, ...(b.dataset.level ? { level: b.dataset.level } : {}) })
  if (!['practice', 'eval', 'team', 'duel'].includes(b.dataset.mode)) { closeMenu(); modeBtn.focus() }
})
document.addEventListener('click', (e) => {
  if (!menu.hidden && !menu.contains(e.target)) closeMenu()
  if (!e.target.closest('#clsBtn, #clsMenu')) closeClsMenu()
  const p = e.target.closest('[data-panel]')
  if (p) openPanel(p.dataset.panel, panelCtx, p)
})
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); modeBtn.focus() } })
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('clsMenu')?.hidden === false) { closeClsMenu(); $('clsBtn').focus() } })
const panelCtx = {
  host: $('panelHost'),
  getSettings: () => settings, setSettings,
  getRoster: () => roster, setRoster: (l) => { roster = sanitizeRoster(l); return store('roster', roster) },
  getRecords: () => records, setRecords: (l) => { records = sanitizeRecords(l); return store('records', records) },
  grade: () => pick.grade, cls: () => pick.cls, toast, onChange: renderHome,
}

// ---------- 연결 ----------
if (!local) await (await import('./src/link.mjs')).loadIce()
const signal = local ? (await import('./src/signal-local.mjs')).createLocalSignal() : (await import('./src/signal-firebase.mjs')).createFirebaseSignal()
let link = null, session = null, clsLabel = ''
const aimFilter = createAimFilter()
let lastRaw = { yaw: 0, pitch: 0 }, aimOwner = null, snapNext = true
const zeroFits = new Map(), bestGroup = new Map()
let zeroQueue = [], zeroing = null, game = null, pulling = false, lastResult = new Map()
const duelAim = new Map()   // 1대1: 학생별 조준 필터
const guessPts = new Map()   // 관전 예측 점수: 이번 수업에만(저장 안 함)
let guess = null             // { of: 사수, votes: Map(학생 → 맞힌다?), open }
const doneSquads = new Set()   // 이번 수업에 다 쏜 조(사대 화면 진행 줄)
let padsSince = 0              // 지금 조가 사대에 불린 시각: 오래 안 들어온 학생 표시
const squadAvg = new Map()   // 이번 수업 스테이지 조 대항: 조 → 평균 점수(인원이 달라 평균)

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
  link.send(peerId, { t: 'seat', name: st.name, squad: st.squad, pad: cur ? padOf(st.id) : null, turn: cur, note: cur ? '' : session.lineup() ? (settings.mode === 'duel' ? '1대1 선수로 뽑히면 알려 줘요.' : '선생님이 부르면 알려 줘요.') : `지금 ${session.current()}조가 쏘고 있어요. 기다려요.` })
}

function onMessage(id, raw) {
  const m = sanitizeMessage(raw)
  if (!m || !session) return
  if (m.t === 'pong') return meterPong(m.id)
  if (m.t === 'pick') {
    const r = session.pick(id, m.id)
    if (!r.ok && r.why === 'taken') return askTransfer(id, m.id)
    r.ok ? sendSeat(id) : sendRoster(id)
    return renderLobby()
  }
  const sid = session.studentOf(id)?.id
  if (!sid) return
  if (m.t === 'za') {
    if (!zeroAsk.has(sid)) return
    clearTimeout(zeroAsk.get(sid)); zeroAsk.delete(sid)
    return m.ok ? resumed(sid) : rejoined(sid, false)
  }
  if (m.t === 'g') { if (guess?.open && guess.of !== sid && !game?.order.includes(sid)) guess.votes.set(sid, m.v); return }
  if (m.t === 'cv') { if (game?.coach?.by === sid) game.coach.v = settings.coachItems.map((_, i) => m.v[i] ?? true); return }
  if (m.t === 'unpick') {
    // 이번 조 사격에 들어간 학생은 기록이 섞이니 교사만 뺄 수 있다
    if (game?.per.has(sid)) return send(sid, { t: 'state', phase: 'wait' })
    return removeFromPad(sid)
  }
  if (m.t === 'aim' && game?.duel && !zeroing) {
    const k = game.duel.pair.indexOf(sid), d = duelAim.get(sid)
    if (k < 0 || !d) return
    d.raw = d.f.feed(m, performance.now())
    const at = anglesToScreen(toScreenAngles(sid, d.raw), geo)
    if (d.snap) { d.snap = false; range.setAim(at, k) } else range.steerAim(at, k)
  } else if (m.t === 'aim') {
    if (sid !== aimOwner) return
    const now = performance.now(); if (lastAimAt) aimGaps.push(now - lastAimAt); lastAimAt = now; if (aimGaps.length > 30) aimGaps.shift()
    lastRaw = aimFilter.feed(m, now)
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
    if (zeroing?.sid === sid) { if (zeroing.i < 3) { recoil = 1; sound?.shot(); muzzleBlast() } zeroShot() }
    else if (game?.duel && range.flying()) { const k = game.duel.pair.indexOf(sid); if (k >= 0 && range.fire(k)) { sound?.shot(); muzzleBlast(k) } }
    else if (game && sid === game.active && range.flying()) {
      game.shotsThisClay++
      const r = range.fire()
      if (r) { recoil = 1; sound?.shot(); muzzleBlast() }
      if (r && !r.hit) { game.lastMiss = r.missM; game.lastSide = r.miss; if (r.mark && settings.mode !== 'eval') range.markMiss(r.mark) }
    }
  } else if (m.t === 'ready' && game && sid === game.active && !zeroing && !game.busy && session.statusOf(sid) === 'ready' && settings.mode !== 'zero') callFor(sid)
}

const zeroAsk = new Map()   // 다시 붙은 학생 → 대답을 기다리는 타이머
// 다시 붙은 학생: 화면만 꺼졌던 폰은 영점을 갖고 있으니 물어보고 이어 쏜다.
// 새로고침한 폰은 영점을 잃었으니 다시 맞출 때까지 차례에서 뺀다
function rejoined(sid, samePhone = true) {
  const s = session.statusOf(sid)
  clearTimeout(zeroAsk.get(sid)); zeroAsk.delete(sid)
  if (!session.isCurrent(sid) || !s || s === 'done') return
  if (samePhone && zeroFits.has(sid)) {
    if (game?.active === sid && range.flying()) game.voidClay = true
    const now = session
    // 직접 연결이 안 되면 폰의 대답은 중계로 넘어간 뒤(5초)에야 온다
    zeroAsk.set(sid, setTimeout(() => { if (session === now) rejoined(sid, false) }, 8000))
    return send(sid, { t: 'zq' })
  }
  zeroQueue = zeroQueue.filter((x) => x !== sid)
  if (zeroing?.sid === sid) cancelZero()
  session.setZeroing(sid, true); zeroFits.delete(sid)
  if (game?.duel?.pair.includes(sid)) {
    // 1대1: 날던 클레이는 판정 없이 치우고, 영점을 다시 맞추면 이어 간다
    if (range.flying() || pulling) { range.abort(); pulling = false; game.busy = false }
    duelAim.get(sid).snap = true
  } else if (game?.active === sid) {
    if (range.flying()) game.voidClay = true
    else { endTurn(); nextTurn() }
  }
  // 큰 화면은 영점을 처음부터 다시 받는다. 폰도 맞추게 알려야 한다(안 알리면 폰은 영점 화면에서 멈춘 채로 남는다)
  send(sid, { t: 'state', phase: 'calib' })
  renderLobby(); renderCard()
}
// 영점이 남아 있는 폰: 하던 데서 잇는다
function resumed(sid) {
  if (!session.isCurrent(sid) || !game || game.duel || zeroing?.sid === sid) return
  if (game.active !== sid || range.flying()) return send(sid, { t: 'state', phase: 'wait' })
  if (!pulling) nextTurn()
}
// 폰 방향이 흘러가 좌우로 벗어났으면, 지금 겨눈 쪽을 트랩하우스로 다시 잡는다
function fixDrift(sid, raw, k = 0, px) {
  if (!raw || !zeroFits.has(sid) || !range.sideOff(k, px)) return
  zeroFits.set(sid, recenterYaw(zeroFits.get(sid), raw, screenToAngles(range.holdPoint(), geo).yaw))
  range.setAim(anglesToScreen(toScreenAngles(sid, raw), geo), k)
}
function endTurn() { guess = null; game.active = null; game.turnOpen = false; aimOwner = null; range.setShowAim(false) }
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
  zeroFits.delete(sid); clearTimeout(zeroAsk.get(sid)); zeroAsk.delete(sid)
  if (zeroing?.sid === sid) return startZero(sid)
  if (!zeroQueue.includes(sid)) zeroQueue.push(sid)
  if (zeroQueue[0] !== sid || zeroing) send(sid, { t: 'state', phase: 'wait' })
  pumpZero(); renderLobby()
}
function pumpZero() {
  if (zeroing || !zeroQueue.length || (game && (range.flying() || pulling || game.busy))) return
  startZero(zeroQueue.shift())
}
// 총열은 늘 보이고, 조준점은 쏘기 전 영점에서만. 무엇을 할지 큰 화면에 계속 써 둔다
function showZero(z) {
  const aim = settings.mode !== 'zero', where = ['가운데', '왼쪽', '오른쪽'][z.i]
  range.setZeroView({ targets: z.targets.map(uvToPx), current: z.i < 3 ? z.i : -1, marks: z.marks, aim,
    guide: where && `${z.i + 1}/3  ${where} 표적에 ${aim ? '조준점을' : '총열을'} 맞추고 핸드폰을 누르세요` })
}
function startZero(sid) {
  const targets = zeroTargets(range.holdPoint())
  zeroing = { sid, i: 0, targets, samples: [], marks: [] }
  aimOwner = sid; aimFilter.reset(); snapNext = true
  showZero(zeroing)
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
  showZero(z)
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
  closeMenu(); closeClsMenu(); closePanel()
  const list = studentsOf(roster, pick.grade, pick.cls)
  session = createSession({ students: list })
  if (settings.mode === 'duel') session.setLineup([])   // 1대1은 조 대신 교사가 고른 두 명
  clsLabel = `${pick.grade}학년 ${pick.cls}반`
  zeroFits.clear(); bestGroup.clear(); zeroQueue = []; zeroing = null; game = null; lastResult = new Map(); squadAvg.clear(); doneSquads.clear(); padsSince = Date.now(); guessPts.clear(); guess = null
  const code = String(Math.floor(100000 + Math.random() * 900000))
  const phoneUrl = new URL(`phone.html${local ? '?local' : ''}#${code}`, location.href).href
  const qr = qrcode(0, 'M'); qr.addData(phoneUrl); qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
  $('qr').innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="핸드폰 접속 QR"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`
  $('code').textContent = code
  // 사격 중에 폰 창이 닫힌 학생이 다시 들어올 수 있게 게임 화면에도 QR과 방 번호를 접어 둔다
  $('rjQr').innerHTML = $('qr').innerHTML; $('rjUrl').replaceChildren(`${location.host}/`, document.createElement('wbr'), new URL('p', location.href).pathname.slice(1)); $('rjCode').textContent = code
  toggleRejoin(false)
  $('codeHelp').textContent = `QR이 안 찍히면 ${new URL('p', location.href).href.replace(/^https?:\/\//, '')} 에 들어가 이 숫자를 넣어요`
  $('modeNote').textContent = `${clsLabel}, ${modeLabel(settings)} 모드`
  link = hostLink({ code, signal, onPeer: (id) => { const st = session.studentOf(id); if (!st) return sendRoster(id); rejoined(st.id); sendSeat(id) }, onMessage })
  if (local) window.__host = { muzzleBlast, code, session: () => session, game: () => game, banner, range }
  range.setOptions(practiceOpts()); applyWeather()
  homeFx.stop(); homeFx.fire()
  // 쏘고 나면 큰 클레이가 돌며 작아져 트랩하우스 안으로 들어가고, 그 자리에 사격장이 열린다
  const s = stage.getBoundingClientRect(), h = hero.getBoundingClientRect()
  const dx = s.left + s.width * 0.5 - (h.left + h.width / 2), dy = s.top + s.height * 0.355 - (h.top + h.height / 2)
  hero.animate([
    { transform: 'translate(-50%, 0) rotate(-6deg) scale(1)', opacity: 1 },
    { transform: `translate(calc(-50% + ${dx * 0.6}px), ${dy * 0.35}px) rotate(-30deg) scale(.45)`, opacity: 1, offset: 0.55 },
    { transform: `translate(calc(-50% + ${dx}px), ${dy}px) rotate(-60deg) scale(.04)`, opacity: 0 },
  ], { duration: 1300, delay: 120, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'both' })
  stage.dataset.s = 'lobby'
  renderLobby()
}
$('back').addEventListener('click', () => {
  if (game && !confirm('사격 중이에요. 처음으로 가면 이 조의 기록은 저장되지 않아요. 갈까요?')) return
  game = null; zeroing = null; zeroQueue = []; range.setZeroView(null); range.setShowAim(false)
  reqFor = null; $('req').hidden = true
  link?.close(); link = null; session = null
  hero.getAnimations().forEach((a) => a.cancel())
  stage.dataset.s = 'home'
  renderHome()
  homeFx.stop(); homeFx.arrive(350)
})

function renderLobby() {
  if (!session) return
  stage.classList.toggle('zeroing', !!zeroing)
  const pads = session.pads()
  $('count').textContent = `${clsLabel} ${session.total()}명 중 ${session.joinedCount()}명 들어왔어요`
  const duel = settings.mode === 'duel', lu = session.lineup()
  $('squad').textContent = duel ? '1대1' : lu ? '직접 고른 학생' : `지금 ${session.current()}조`
  const many = session.squads().length > 1
  $('nextBtn').hidden = (!many && !lu) || duel
  renderDuelPick()
  $('nextBtn').textContent = lu ? '조 순서로 돌아가기' : '다음'
  $('pickBtn').hidden = duel || !!lu
  $('nextBtn').disabled = !!game; $('pickBtn').disabled = !!game
  const canGo = !game && session.canStart() && !zeroing
  if (canGo && $('startBtn').disabled && stage.dataset.s === 'lobby') sound?.clear()   // 모두 준비된 순간 한 번
  $('startBtn').disabled = !canGo
  renderNextUp()
  const busy = pads.filter((p) => p.status === 'zeroing').map((p) => p.name)
  $('waitNote').textContent = busy.length ? `${busy.join(', ')} 영점 맞추는 중` : ''
  // 사대는 늘 5칸: 조 인원이 적으면 남는 칸은 빈 사대로 흐리게(조가 5명 넘으면 그만큼 늘린다)
  const slots = Math.max(5, pads.length)
  $('pads').style.gridTemplateColumns = `repeat(${slots}, 1fr)`
  const empties = Array.from({ length: slots - pads.length }, (_, i) => Object.assign(document.createElement('div'), { className: 'pad none', innerHTML: `<div class="no">${pads.length + i + 1}</div><div class="nm">빈 사대</div><div class="st2">&nbsp;</div>` }))
  $('pads').replaceChildren(...pads.map((p) => {
    const b = document.createElement('button')
    b.type = 'button'
    const mins = Math.floor((Date.now() - padsSince) / 60000), late = p.status === 'empty' && mins >= 1
    b.className = 'pad' + (late ? ' late' : '') + (p.status === 'empty' ? ' off' : ' in') + (p.status === 'zeroing' ? ' busy' : '') + (duel ? ' ' + TINT[p.pad - 1] : '')
    const st = { empty: late ? `${mins}분째 안 들어옴` : '안 들어옴', zeroing: zeroing?.sid === p.sid ? '영점사격 중' : '영점 맞추는 중', ready: '영점 준비됨', done: lastResult.get(p.sid) ?? '다 쐈어요' }[p.status]
    const nm = Object.assign(document.createElement('div'), { className: 'nm' })
    nm.append(Object.assign(document.createElement('span'), { className: 'sno', textContent: p.sno }), p.name)
    const ic = { ready: 'ok', zeroing: 'aim' }[p.status]
    if (ic) b.append(Object.assign(document.createElement('div'), { className: 'ic ' + ic }))
    b.append(Object.assign(document.createElement('div'), { className: 'no', textContent: p.pad }), nm, Object.assign(document.createElement('div'), { className: 'st2', textContent: st }))
    if (p.sid) {
      b.title = '눌러서 사대에서 빼기'
      b.addEventListener('click', () => {
        if (game || !confirm(`${p.name}을(를) 사대에서 뺄까요? 핸드폰에 명단이 다시 떠요.`)) return
        removeFromPad(p.sid)
      })
    } else b.disabled = true
    return b
  }), ...empties)
}

// 폰을 바꿔 들어온 학생: 다른 학생이 이름을 가로채지 않게 교사가 큰 화면에서 허락한다
let reqFor = null
function askTransfer(peer, sid) {
  if (reqFor) sendRoster(reqFor.peer)   // 먼저 온 요청은 거절로 정리
  const s = studentsOf(roster, pick.grade, pick.cls).find((x) => x.id === sid)
  reqFor = { peer, sid }
  $('reqText').textContent = `${s?.name ?? ''} 학생이 다른 폰으로 들어오려고 해요`
  $('req').hidden = false
}
function answerTransfer(ok) {
  const r = reqFor
  reqFor = null; $('req').hidden = true
  if (!r || !session) return
  if (!ok) return sendRoster(r.peer)
  const old = session.peerOf(r.sid)
  session.transfer(r.sid, r.peer)
  if (old) sendRoster(old)
  rejoined(r.sid, false); sendSeat(r.peer)
  renderLobby()
}
$('bkSave').addEventListener('click', () => saveBackup(panelCtx))
$('reqOk').addEventListener('click', () => answerTransfer(true))
$('reqNo').addEventListener('click', () => answerTransfer(false))

// 사대에 설 학생 직접 고르기: 1대1 선수, 평가 보충 응시, 시범 사격 등. 들어온 학생 누구나(조 무관)
function renderDuelPick() {
  const box = $('duelPick'), lu = session.lineup(), duel = settings.mode === 'duel', max = duel ? 2 : session.stations()
  box.hidden = !lu
  if (!lu) return
  $('pickTitle').textContent = duel ? '1대1 선수 고르기' : `사대에 설 학생 고르기 (${max}명까지)`
  $('pickNote').textContent = duel ? '먼저 누른 학생이 파랑, 다음이 빨강. 다시 누르면 빠져요' : '평가 보충 응시, 시범 사격처럼 조와 상관없이 쏠 때. 기록은 원래 조로 남아요'
  $('duelChips').replaceChildren(...studentsOf(roster, pick.grade, pick.cls).map((s) => {
    const k = lu.indexOf(s.id), b = Object.assign(document.createElement('button'), { type: 'button', className: k < 0 ? '' : duel ? TINT[k] : 'on', textContent: s.name })
    if (k >= 0) b.append(Object.assign(document.createElement('small'), { textContent: duel ? TINT_KO[k] : `${k + 1}번 사대` }))
    b.disabled = !session.peerOf(s.id) || !!game
    b.title = session.peerOf(s.id) ? '' : '아직 안 들어왔어요'
    b.addEventListener('click', () => setDuelists(k >= 0 ? lu.filter((x) => x !== s.id) : lu.length >= max ? (toast(`${max}명까지예요. 바꿀 학생을 먼저 눌러 빼세요.`), lu) : [...lu, s.id]))
    return b
  }))
}
function setDuelists(next) {
  const before = session.lineup()
  if (game || (next && before && next.join() === before.join())) return
  session.setLineup(next); padsSince = Date.now()
  zeroQueue = zeroQueue.filter((x) => session.isCurrent(x))
  if (zeroing && !session.isCurrent(zeroing.sid)) cancelZero()
  // 조 ↔ 직접 고르기를 오가면 반 전체의 차례가 바뀌니 모두에게, 아니면 바뀐 학생에게만 알린다
  const who = !before || !next ? studentsOf(roster, pick.grade, pick.cls).map((s) => s.id) : [...new Set([...before, ...next])]
  for (const sid of who) { const p = session.peerOf(sid); if (p) sendSeat(p) }
  pumpZero(); renderLobby()
}

// QR 밑 상자: 조 진행(끝난 조 ✓, 지금 조) + 다음 조 학생(미리 들어온 학생 ✓). 조가 하나거나 직접 고르기 중엔 숨김
function renderNextUp() {
  const box = $('nextUp'), sq = session.squads(), cur = session.current()
  box.hidden = sq.length < 2 || !!session.lineup()
  if (box.hidden) return
  const el = (t, c, x) => Object.assign(document.createElement(t), { className: c, textContent: x })
  $('nuProg').replaceChildren(...sq.flatMap((q, i) => [...(i ? [el('i', '', '—')] : []), q === cur ? el('span', 'now', `${q}조 지금`) : el('span', doneSquads.has(q) ? 'd' : '', `${q}조${doneSquads.has(q) ? ' ✓' : ''}`)]))
  const nx = session.nextLabel(), kids = studentsOf(roster, pick.grade, pick.cls).filter((s) => s.squad === nx)
  $('nuHead').replaceChildren(el('b', '', `다음은 ${nx}조`), ' · 미리 QR 찍고 이름을 골라 두세요')
  $('nuWho').replaceChildren(...kids.map((s) => { const on = !!session.peerOf(s.id), w = el('span', on ? 'on' : '', ''); w.append(el('small', '', `${s.grade}${s.cls}${String(s.no).padStart(2, '0')}`), s.name + (on ? ' ✓' : '')); return w }))
}
// 안 들어온 시간이 바뀌어 보이게 사대 화면을 가끔 다시 그린다
setInterval(() => { if (session && stage.dataset.s === 'lobby' && !game) renderLobby() }, 15000)

function removeFromPad(sid) {
  const peer = session.peerOf(sid)
  zeroQueue = zeroQueue.filter((x) => x !== sid)
  if (zeroing?.sid === sid) cancelZero()
  session.unpick(sid)
  pumpZero()
  if (peer) sendRoster(peer)
  renderLobby()
}

function nextSquad() {
  cancelZero()
  session.next(); padsSince = Date.now()
  zeroQueue = []; zeroFits.clear(); lastResult = new Map()
  for (const s of studentsOf(roster, pick.grade, pick.cls)) { const p = session.peerOf(s.id); if (p) sendSeat(p) }
  renderLobby()
}
$('nextBtn').addEventListener('click', () => { if (!game) session.lineup() ? setDuelists(null) : nextSquad() })
$('pickBtn').addEventListener('click', () => { if (!game) setDuelists([]) })
$('startBtn').addEventListener('click', startGame)

// ---------- 교대 사격 ----------
function startGame() {
  if (game || !session.canStart() || zeroing) return
  if (settings.mode === 'duel') return startDuel()
  const order = session.turnOrder()
  const per = new Map(order.map((sid) => [sid, { clays: 0, hits: 0, first: 0, res: [], rounds: 0, rh: [], rf: [], run: createStageRun(), dirs: evalDirections(settings.evalClays * settings.evalRounds, Math.random) }]))
  game = { order, per, idx: -1, active: null, shotsThisClay: 0, voidClay: false, busy: true, lastMiss: null, round: 1, brk: false }
  for (const sid of order) send(sid, { t: 'state', phase: 'wait' })
  stage.dataset.s = 'game'
  renderCard()
  const g = game
  setTimeout(() => { if (game !== g) return; game.busy = false; nextTurn() }, 1400)
}

function nextTurn() {
  if (!game || zeroing || game.busy || game.brk) return
  if (zeroQueue.length) return pumpZero()
  if (game.duel) return duelNext()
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
  game.active = sid; game.turnOpen = true; game.shotsThisClay = 0; game.voidClay = false; game.lastMiss = null; game.lastSide = null
  aimOwner = sid; aimFilter.reset(); snapNext = true
  range.setOptions(settings.mode === 'eval' ? EVAL_LEVEL : settings.mode === 'stage' ? stageParams(p.run.state().stage) : practiceOpts())
  // 영점을 다시 맞춰야 하는 학생 폰은 그대로 둔다(대기로 바꾸면 영점을 못 맞춘다)
  for (const o of game.order) if (o !== sid && ['ready', 'done'].includes(session.statusOf(o))) send(o, { t: 'state', phase: 'wait' })
  if (game.coach?.of !== sid) { commitCoach(); assignCoach(sid) }
  if (settings.mode !== 'zero') openGuess(sid)
  $('pillTurn').textContent = `${padOf(sid)}번 사대 차례`
  renderCard()
  if (settings.mode === 'zero') { range.setShowAim(false); return startZero(sid) }
  range.setShowAim(true)
  callout(`${padOf(sid)}번 ${nameOf(sid)}`, '', 1500)
  // 클레이마다 장전부터(12-23 학생 의견). 평가는 총이 닫힌 채로 시작한다
  send(sid, { t: 'state', phase: 'aim', ...(settings.mode !== 'eval' ? { load: true } : {}) })
}

// 다음 차례 학생이 지금 쏘는 친구를 체크한다(영점사격 모드, 혼자 남았을 때, 항목이 없을 때는 없음)
// 관전 예측: 이번 조가 아닌, 들어와 있는 학생들(코치 맡은 학생 빼고)이 폰으로 고른다. 큰 화면엔 띄우지 않는다
function guessers() {
  return studentsOf(roster, pick.grade, pick.cls).map((s) => s.id).filter((id) => session.peerOf(id) && !game.order.includes(id) && id !== game.coach?.by)
}
function openGuess(sid) {
  if (!game || game.duel) return
  guess = { of: sid, votes: new Map(), open: true }
  for (const g of guessers()) send(g, { t: 'guess', name: nameOf(sid), pad: padOf(sid), pts: guessPts.get(g) ?? 0 })
}
function closeGuess() {
  if (!guess?.open) return
  guess.open = false
  for (const g of guessers()) send(g, { t: 'gclose' })
}
function settleGuess(hit) {
  const g = guess
  guess = null
  if (!g) return
  let right = 0
  for (const [sid, v] of g.votes) if (v === hit) { right++; guessPts.set(sid, (guessPts.get(sid) ?? 0) + 10) }
  const top = [...guessPts].sort((a, b) => b[1] - a[1])[0]
  for (const s of guessers()) {
    const v = g.votes.get(s)
    send(s, { t: 'gres', name: nameOf(g.of), hit, ok: v === undefined ? null : v === hit, pts: guessPts.get(s) ?? 0, right, n: g.votes.size, ...(top ? { top: nameOf(top[0]), tp: top[1] } : {}) })
  }
}

function assignCoach(sid) {
  const items = settings.coachItems
  if (!items.length || settings.mode === 'zero') return
  const { order } = game, i = order.indexOf(sid)
  const by = [...order.slice(i + 1), ...order.slice(0, i)].find((o) => session.statusOf(o) === 'ready')
  if (!by) return
  game.coach = { by, of: sid, v: items.map(() => true) }
  send(by, { t: 'coach', name: nameOf(sid), items: [...items] })
}
function commitCoach() {
  const c = game?.coach
  if (!c) return
  const p = game.per.get(c.of)
  p.cv ??= settings.coachItems.map(() => ({ n: 0, g: 0 }))
  c.v.forEach((ok, i) => { if (p.cv[i]) { p.cv[i].n++; if (ok) p.cv[i].g++ } })
  game.coach = null
}
const posePct = (p) => { const n = (p.cv ?? []).reduce((a, x) => a + x.n, 0); return n ? Math.round((100 * p.cv.reduce((a, x) => a + x.g, 0)) / n) : null }

function callFor(sid) {
  if (range.flying() || pulling) return
  // 트랩하우스를 겨누고 누르는 순간이라, 흘러간 좌우 영점을 여기서 다시 잡는다
  if (settings.holdCheck) fixDrift(sid, lastRaw)
  if (settings.holdCheck && !range.nearHold()) {
    callout('트랩하우스 위를 겨누고 누르세요', '', 1600)
    return send(sid, { t: 'state', phase: 'aim' })
  }
  // 배우는 단계라 풀을 부른 뒤 준비할 틈을 준다. 대기 시간을 ±0.35초 흔들어 타이밍을 외워 미리 쏘지 못하게
  pulling = true
  callout('풀!', '', 1200); sound?.pull()
  send(sid, { t: 'state', phase: 'pull' })
  const p = game.per.get(sid)
  const g = game
  const dir = settings.mode === 'eval' ? p.dirs[p.clays] : ['left', 'center', 'right'][Math.floor(Math.random() * 3)]
  setTimeout(() => {
    pulling = false
    if (game !== g || game.active !== sid || range.flying() || zeroing || session.statusOf(sid) !== 'ready') return
    range.launch(dir, Math.random, performance.now())
    closeGuess()
    sound?.toss()
    send(sid, { t: 'state', phase: 'flying' })
  }, Math.max(0, settings.pullDelay + (Math.random() - 0.5) * 0.7) * 1000)
}

range.onResolve((r) => {
  if (game?.duel) return duelResolve(r)
  if (!game?.active || zeroing) return
  const sid = game.active, p = game.per.get(sid)
  game.busy = true; game.turnOpen = false
  if (game.voidClay) {
    guess = null
    callout('연결이 끊겨 이 클레이는 무효예요', '', 1800)
  } else {
    const first = r.hit && game.shotsThisClay === 1, scoreBefore = p.run.state().score
    settleGuess(r.hit)
    p.clays++; p.res.push(r.hit)
    if (r.hit) { p.hits++; if (first) p.first++ }
    const ri = game.round - 1
    p.rh[ri] = (p.rh[ri] ?? 0) + (r.hit ? 1 : 0); p.rf[ri] = (p.rf[ri] ?? 0) + (first ? 1 : 0)
    if (settings.mode === 'stage') {
      const before = p.run.state().stage, st = p.run.shot(r.hit, first), last = p.res.slice(-STAGE.clays)
      // 단계가 바뀌는 건 그 단계 5개를 다 쏜 순간뿐이라, 마지막 5개가 곧 그 단계 기록이다
      const passed = last.filter(Boolean).length >= stagePass(before)
      if (st.done) session.setDone(sid)
      if (st.stage > before || st.done) {
        const prevBest = Math.max(-1, ...records.filter((x) => x.sid === sid && x.mode === 'stage').map((x) => x.score))
        lvBanner = { up: st.stage > before, all: st.done && passed && before === STAGE.max, n: before, end: st.stage, score: st.score, res: last, need: stagePass(before), best: st.done && prevBest >= 0 && st.score > prevBest }
        send(sid, { t: 'stage', n: before, ok: st.stage > before || lvBanner.all })
      }
    } else if (p.clays >= (settings.mode === 'eval' ? settings.evalClays * game.round : settings.mode === 'team' ? settings.teamClays : settings.shots)) session.setDone(sid)
    if (r.hit) {
      sound?.smash(r.smoke)
      stage.classList.remove('shake', 'shake-big'); void stage.offsetWidth; stage.classList.add(r.smoke ? 'shake-big' : 'shake')
      // 스테이지는 얻은 점수를 같이(통과 보너스는 띠에서 따로)
      const gain = settings.mode === 'stage' ? p.run.state().score - scoreBefore - (lvBanner?.up || lvBanner?.all ? stageBonus(lvBanner.n) : 0) : 0
      // 평가는 흔들리지 않게 연속 명중을 알리지 않는다
      const combo = settings.mode === 'eval' ? 0 : comboOf(p.res)
      if (combo > 1) setTimeout(() => sound?.combo(combo), 180)
      callout(`${combo > 1 ? `${combo}연속 ` : ''}${r.smoke ? '스모크볼' : '명중'}${gain ? ` +${gain}` : ''}`, 'hit', 1300)
      $('call').style.setProperty('--combo', combo > 1 ? Math.min(combo, 6) : 0)
    } else {
      // 평가 중엔 빗나간 쪽을 말하지 않는다(끝나고 폰에 가장 많은 실수만)
      const sk = r.miss ?? game.lastSide, cm = settings.mode === 'practice' && Number.isFinite(game.lastMiss) && game.lastMiss < 0.6 ? `${Math.round(game.lastMiss * 100)}cm` : ''
      const side = settings.mode === 'eval' ? null : MISS_SHORT[sk] && `${cm && `${cm} · `}${MISS_SHORT[sk]} · ${MISS_TIP[sk]}`
      if (sk) { const p = game.per.get(sid); if (p) (p.misses ||= {})[sk] = (p.misses[sk] ?? 0) + 1 }
      callout(side || (cm ? `${cm} 차이` : '실중'), '', 1500)
    }
    const miss = r.hit || settings.mode === 'eval' ? undefined : r.miss ?? game.lastSide ?? undefined
    send(sid, { t: 'result', seq: (p.clays + p.rounds) % 10000, hit: r.hit, smoke: r.smoke, ...(miss ? { miss } : {}) })
  }
  const showLv = lvBanner
  lvBanner = null
  if (showLv) setTimeout(() => banner(showLv), 900)
  game.voidClay = false
  renderCard()
  const g = game
  setTimeout(() => { if (game !== g) return; game.busy = false; nextTurn() }, showLv ? 3600 : 1700)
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

function finishSquad(early = false) {
  if (game.duel) return finishDuel()
  commitCoach()
  if (!early && settings.mode === 'eval' && game.round < settings.evalRounds) return roundBreak()
  const at = Date.now(), list = studentsOf(roster, pick.grade, pick.cls), mode = settings.mode
  // 조별 대결은 연습 보통과 같은 조건이라 기록·성장 그래프에는 연습 보통으로 남긴다
  const recMode = mode === 'team' ? 'practice' : mode
  const rows = game.order.map((sid) => {
    const s = list.find((x) => x.id === sid), p = game.per.get(sid), g = bestGroup.get(sid), st = p.run.state()
    const rate = p.clays ? Math.round((100 * p.hits) / p.clays) : null
    const prev = recMode === 'practice' || recMode === 'eval' ? prevDayRate(records, sid, recMode, at) : null
    const prevBest = Math.max(-1, ...records.filter((x) => x.sid === sid && x.mode === 'stage').map((x) => x.score))
    lastResult.set(sid, mode === 'zero' ? `최고 탄착군 ${Number.isFinite(g) ? g + 'cm' : '-'}` : mode === 'stage' ? `${st.stage}단계 ${st.score}점` : `${p.hits} / ${p.clays} 명중`)
    return {
      s, sid, pad: padOf(sid), p, g: Number.isFinite(g) ? g : null, rate, st, shot: mode === 'zero' ? p.rounds > 0 : p.clays > 0,
      delta: rate !== null && prev !== null ? rate - prev : null, newBest: mode === 'stage' && p.clays > 0 && st.score > prevBest && prevBest >= 0,
    }
  })
  // 한 발도 안 쏜 학생(건너뜀·중간 끝내기)은 기록을 남기지 않는다
  records = addRecords(records, rows.filter((r) => r.shot).map(({ s, sid, p, g, st }) => ({
    at, sid, grade: s.grade, cls: s.cls, no: s.no, name: s.name, squad: s.squad, mode: recMode,
    level: mode === 'team' ? 'normal' : mode === 'practice' ? settings.level : mode,
    clays: mode === 'zero' ? 0 : p.clays, hits: p.hits, first: p.first,
    score: mode === 'stage' ? st.score : p.hits, group: mode === 'zero' ? g : null,
    rh: mode === 'eval' ? p.rh.map((x) => x ?? 0) : null, pose: posePct(p),
  })))
  const saved = store('records', records)
  if (!session.lineup()) doneSquads.add(session.current())
  for (const r of rows) sendMe(r, mode)
  // 경기 중 들어온 학생은 이제 사대에서 영점
  for (const p of session.pads()) if (p.status === 'zeroing' && !game.per.has(p.sid)) send(p.sid, { t: 'state', phase: 'calib' })
  game = null; aimOwner = null; pulling = false
  range.setShowAim(false)
  showResult(rows, mode, saved)
}

// 평가 라운드 하나가 끝남: 이번 라운드 결과만 보여 주고, 교사가 다음 라운드를 연다
function roundBreak() {
  commitCoach()
  const list = studentsOf(roster, pick.grade, pick.cls), ri = game.round - 1, n = settings.evalClays
  const rows = game.order.map((sid) => {
    const p = game.per.get(sid), res = p.res.slice(ri * n, ri * n + n), hits = p.rh[ri] ?? 0
    return { s: list.find((x) => x.id === sid), sid, pad: padOf(sid), p: { res, hits, first: p.rf[ri] ?? 0, clays: res.length }, g: null, st: p.run.state(),
      rate: res.length ? Math.round((100 * hits) / res.length) : null, shot: res.length > 0, delta: null, newBest: false }
  })
  game.brk = true; game.active = null; aimOwner = null
  range.setShowAim(false)
  for (const sid of game.order) send(sid, { t: 'state', phase: 'wait' })
  showResult(rows, 'eval', true, game.round)
}
function nextRound() {
  game.brk = false; game.round++; game.idx = -1; game.busy = true
  session.again()
  stage.dataset.s = 'game'
  callout(`${game.round}라운드`, '', 1400)
  renderCard()
  const g = game
  setTimeout(() => { if (game !== g) return; game.busy = false; nextTurn() }, 1400)
}

// 평가가 끝나면 가장 많이 한 실수 하나: 다음 연습의 숙제
function worstMiss(p) {
  const [k, n] = Object.entries(p.misses ?? {}).sort((a, b) => b[1] - a[1])[0] ?? []
  return k ? ` 많은 실수: ${MISS_SHORT[k]} ${n}번, ${MISS_TIP[k]}.` : ''
}

function sendMe(r, mode) {
  const g = growthOf(records, r.sid), { p } = r
  const d = r.delta === null ? '' : r.delta === 0 ? ' 지난번과 같아요.' : r.delta > 0 ? ` 지난번보다 ▲ ${r.delta}%p` : ` 지난번보다 ▼ ${-r.delta}%p`
  const big = mode === 'zero' ? (r.g === null ? '-' : `${r.g}cm`) : mode === 'stage' ? `${r.st.score}점` : r.rate === null ? '-' : `${r.rate}%`
  const sub = mode === 'zero' ? '세 번 쏜 탄착군 중 가장 작은 크기예요.'
    : mode === 'stage' ? `${r.st.stage}단계까지, ${p.hits}개 명중.${r.newBest ? ' 내 최고 기록!' : ''}`
    : p.clays ? `${p.clays}개 중 ${p.hits}개 명중, 첫 발 ${p.first}개.${mode === 'eval' ? worstMiss(p) : d}`.slice(0, 60) : '이번에는 쏘지 않았어요.'
  const md = (x) => x.replace('.', '월 ') + '일'
  const bests = [g.best && { k: '최고 명중률', v: `${g.best.r}%`, d: md(g.best.d) }, g.stage && { k: '스테이지 최고', v: `${g.stage.s}점`, d: md(g.stage.d) }, g.evalLast && { k: '평가', v: `${g.evalLast.hits} / ${g.evalLast.clays}`, d: md(g.evalLast.d) }].filter(Boolean)
  const cv = p.cv ?? [], pose = posePct(p)
  const weak = cv.map((x, i) => ({ i, bad: x.n - x.g })).filter((x) => x.bad > 0).sort((a, b) => b.bad - a.bad)[0]
  const coach = pose === null ? undefined : `코치 체크 ${pose}% 잘함${weak ? `. 더 연습: ${settings.coachItems[weak.i]}` : ''}`.slice(0, 60)
  send(r.sid, { t: 'me', ...(coach ? { coach } : {}), head: `${r.s.name}, 오늘 ${modeLabel(settings)}`.slice(0, 30), big, sub, days: g.days.map(({ d, r: rr, l }) => ({ d, r: rr, l })), bests })
}

// ---------- 1대1 (시험판): 두 명이 같은 클레이를 함께 노린다. 각자 1발, 먼저 맞히면 1점 ----------
const TINT = ['blue', 'red'], TINT_KO = ['파랑', '빨강']
function startDuel() {
  const pair = session.turnOrder()
  if (pair.length < 2) return toast('1대1 선수 두 명을 고르고, 둘 다 영점을 맞춰야 시작해요.')
  const per = new Map(pair.map((sid) => [sid, { clays: 0, hits: 0, first: 0, res: [], rounds: 0, rh: [], rf: [], run: createStageRun(), dirs: [] }]))
  game = { order: pair, per, idx: -1, active: null, busy: true, duel: { pair, n: 0 } }
  for (const s of pair) duelAim.set(s, { f: createAimFilter(), snap: true })
  for (const sid of session.turnOrder()) send(sid, { t: 'state', phase: 'wait' })
  range.setOptions(practiceOpts()); range.setShooters(2, 1); range.setShowAim(true)
  stage.dataset.s = 'game'
  renderCard()
  callout(`${TINT_KO[0]} ${nameOf(pair[0])} 대 ${TINT_KO[1]} ${nameOf(pair[1])}`, '', 2000)
  const g = game
  setTimeout(() => { if (game !== g) return; game.busy = false; nextTurn() }, 2200)
}
function duelNext() {
  const d = game.duel
  if (d.n >= settings.duelClays) return finishSquad()
  const waiting = d.pair.filter((s) => session.statusOf(s) !== 'ready')
  if (waiting.length) { $('pillTurn').textContent = `${waiting.map(nameOf).join(', ')} 영점 기다리는 중`; return }
  $('pillTurn').textContent = `${TINT_KO[0]} ${nameOf(d.pair[0])} 대 ${TINT_KO[1]} ${nameOf(d.pair[1])}`
  game.busy = true; pulling = true
  d.pair.forEach((s, k) => send(s, { t: 'state', phase: 'pull', tint: TINT[k] }))
  callout('풀!', '', 1200); sound?.pull()
  const g = game
  setTimeout(() => {
    pulling = false
    if (game !== g || d.pair.some((s) => session.statusOf(s) !== 'ready')) { if (game === g) game.busy = false; return }
    // 1대1은 풀을 누르는 순간이 없어, 던지기 직전에 화면 끝 가까이 가 있으면 흘러간 것으로 본다
    d.pair.forEach((s, k) => fixDrift(s, duelAim.get(s).raw, k, 480))
    range.launch(['left', 'center', 'right'][Math.floor(Math.random() * 3)], Math.random, performance.now())
    sound?.toss()
    d.pair.forEach((s, k) => send(s, { t: 'state', phase: 'flying', shots: 1, tint: TINT[k] }))
  }, Math.max(0.6, settings.pullDelay + (Math.random() - 0.5) * 0.7) * 1000)
}
function duelResolve(r) {
  const d = game.duel, by = r.by ?? []
  d.n++
  d.pair.forEach((s, k) => {
    const p = game.per.get(s), hit = by.includes(k)
    p.clays++; p.res.push(hit); if (hit) p.hits++
    send(s, { t: 'result', seq: p.clays % 10000, hit, smoke: false })
  })
  if (by.length) { sound?.smash(false); stage.classList.remove('shake', 'shake-big'); void stage.offsetWidth; stage.classList.add('shake') }
  callout(by.length === 2 ? '동시 명중, 둘 다 1점' : by.length ? `${TINT_KO[by[0]]} ${nameOf(d.pair[by[0]])} 명중` : '둘 다 실중', by.length ? 'hit' : '', 1500)
  renderCard()
  const g = game
  setTimeout(() => { if (game !== g) return; game.busy = false; nextTurn() }, 1900)
}
function finishDuel() {
  const list = studentsOf(roster, pick.grade, pick.cls)
  // 시험판이라 기록은 남기지 않는다(성장 그래프·평가와 섞이지 않게)
  const rows = game.order.map((sid) => ({ s: list.find((x) => x.id === sid), sid, pad: padOf(sid), p: game.per.get(sid), g: null, st: game.per.get(sid).run.state(), rate: null, shot: game.per.get(sid).clays > 0, delta: null, newBest: false }))
  for (const sid of game.order) { lastResult.set(sid, `1대1 ${game.per.get(sid).hits}점`); send(sid, { t: 'state', phase: 'wait' }) }
  game = null; aimOwner = null; pulling = false
  range.setShooters(1, 2); range.setShowAim(false)
  showResult(rows, 'duel', true)
}

// ---------- 조 결과 ----------
function showResult(rows, mode, saved, round = 0) {
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls ?? '', textContent: text ?? '' })
  const main = (r) => (mode === 'zero' ? r.g : mode === 'stage' ? r.st.score : mode === 'duel' ? r.p.hits : r.rate)
  const shot = rows.filter((r) => r.shot && main(r) !== null)
  // 공동 1등은 모두 표시. 영점은 탄착군이 작을수록 잘한 것
  const vals = shot.map(main), topV = mode === 'zero' ? Math.min(...vals) : Math.max(0, ...vals)
  const isTop = (r) => r.shot && main(r) !== null && main(r) === topV && (mode === 'zero' || topV > 0)
  const up = rows.reduce((b, r) => (r.delta > 0 && (!b || r.delta > b.delta) ? r : b), null)
  const n = Math.max(10, ...rows.map((r) => r.p.res.length))
  const rounds = mode === 'eval' && settings.evalRounds > 1
  const who = session.lineup() ? '직접 고른 학생' : `${session.current()}조`
  $('resTitle').textContent = mode === 'duel' ? '1대1 결과' : round ? `${who} ${round}라운드 결과` : `${who} 결과`
  $('resNote').textContent = `${clsLabel}, ${modeLabel(settings)}${mode === 'practice' ? `, 1인당 클레이 ${settings.shots}개` : mode === 'team' ? `, 1인당 클레이 ${settings.teamClays}개, 연습 보통 조건` : mode === 'duel' ? `, 클레이 ${settings.duelClays}개, 먼저 맞히면 1점` : ''}${mode === 'eval' ? `, 라운드당 클레이 ${settings.evalClays}개${rounds ? `, ${round || settings.evalRounds}/${settings.evalRounds}라운드${round ? '' : ' 합계'}` : ''}` : ''}${saved ? '' : '. 기록 저장에 실패했어요'}`
  const head = ['사대', '이름', mode === 'zero' ? '영점 3번' : '클레이', mode === 'zero' ? '최고 탄착군' : mode === 'stage' || mode === 'duel' ? '점수' : '명중률', mode === 'stage' ? '도달 단계' : mode === 'zero' || mode === 'duel' ? '' : '첫 발 명중', mode === 'stage' || mode === 'zero' || mode === 'duel' || round ? '' : '지난번보다']
  $('resHead').replaceChildren(...head.map((t) => el('span', '', t)))
  $('resRows').replaceChildren(...rows.map((r) => {
    const row = el('div', 'rrw'), nm = el('span', 'nm', r.s.name)
    if (isTop(r)) nm.append(el('span', 'tag', mode === 'zero' ? '가장 작은 탄착군' : mode === 'duel' ? (shot.every((x) => main(x) === topV) ? '무승부' : '승리') : '1등'))
    if (r === up) nm.append(el('span', 'tag up', '가장 많이 오름'))
    if (r.newBest) nm.append(el('span', 'tag up', '최고 기록'))
    const strip = el('span', 'strip'); strip.style.gridTemplateColumns = `repeat(${n}, 1fr)`
    for (let i = 0; i < n; i++) strip.append(el('i', i < r.p.res.length ? (r.p.res[i] ? 'o' : 'x') : ''))
    const pct = el('span', 'pct')
    const v = main(r)
    if (!r.shot || v === null) pct.textContent = '-'
    else pct.append(String(v), el('small', '', mode === 'zero' ? 'cm' : mode === 'stage' || mode === 'duel' ? '점' : '%'))
    const first = el('span', 'first')
    if (mode === 'stage' && r.shot) first.append(el('b', '', String(r.st.stage)), '단계')
    else if (mode !== 'zero' && mode !== 'duel' && r.shot) first.append('첫 발 ', el('b', '', String(r.p.first)))
    const d = mode === 'zero' || mode === 'stage' || mode === 'duel' || !r.shot || round ? el('span', 'delta') : r.delta === null ? el('span', 'delta new', '첫 기록') : r.delta === 0 ? el('span', 'delta new', '그대로') : el('span', 'delta ' + (r.delta > 0 ? 'up' : 'dn'), `${r.delta > 0 ? '▲' : '▼'} ${Math.abs(r.delta)}%p`)
    row.append(el('span', 'rno', String(r.pad)), nm, strip, pct, first, d)
    return row
  }))
  // 조 대항(스테이지 점수, 조별 대결 명중률): 이 조 평균과 지금까지 쏜 조 순위. 인원이 달라 평균
  const team = $('resTeam'), shotRows = rows.filter((r) => r.shot), unit = mode === 'team' ? '%' : '점'
  team.hidden = !((mode === 'stage' || mode === 'team') && !round && shotRows.length && !session.lineup())
  if (!team.hidden) {
    const cur = session.current()
    squadAvg.set(cur, mode === 'team' ? Math.round((100 * shotRows.reduce((a, r) => a + r.p.hits, 0)) / shotRows.reduce((a, r) => a + r.p.clays, 0)) : Math.round(shotRows.reduce((a, r) => a + r.st.score, 0) / shotRows.length))
    const ranked = [...squadAvg].sort((a, b) => b[1] - a[1]), all = ranked.length === session.squads().length && ranked.length > 1
    team.replaceChildren(mode === 'team' ? '조 명중률' : '조 평균', el('b', '', `${squadAvg.get(cur)}${unit}`), ...(ranked.length > 1 ? ranked.map(([q, v], i) => el('i', q === cur ? 'me' : '', `${all && i === 0 ? '최종 ' : ''}${i + 1}위 ${q}조 ${v}${unit}`)) : []))
  }
  if (mode === 'duel') {
    const [a, b] = rows
    team.hidden = false
    team.replaceChildren(el('i', 'me', `${a.s.name} ${a.p.hits}`), ':', el('i', 'me', `${b.p.hits} ${b.s.name}`))
  }
  const many = session.squads().length > 1
  // 한 조뿐인 반은 '같은 조 한 번 더'나 '처음으로'만
  $('resNext').hidden = !many && !round && !session.lineup()
  $('resNext').textContent = mode === 'duel' ? '다음 대결 고르기' : session.lineup() && !round ? '다른 학생 고르기' : round ? `${round + 1}라운드 시작` : `다음: ${session.nextLabel()}조`
  $('resAgain').hidden = !!round
  $('resAgain').textContent = mode === 'duel' ? '같은 두 명 한 번 더' : '같은 조 한 번 더'
  stage.dataset.s = 'result'
  callout('')
  ;(many || round ? $('resNext') : $('resAgain')).focus()
}
$('resAgain').addEventListener('click', () => {
  if (game || !session) return
  session.again()
  if (!session.canStart()) { stage.dataset.s = 'lobby'; return renderLobby() }
  startGame()
})
$('resNext').addEventListener('click', () => {
  if (game?.brk) return nextRound()
  if (game || !session) return
  if (session.lineup()) setDuelists([]); else nextSquad()   // 직접 고른 학생 다음엔 다시 고르기
  stage.dataset.s = 'lobby'
  renderLobby()
})
$('resHome').addEventListener('click', () => $('back').click())
function toggleRejoin(on) { $('rjCard').hidden = !on; $('rjBtn').setAttribute('aria-expanded', String(on)) }
$('rjBtn').addEventListener('click', () => toggleRejoin($('rjCard').hidden))
$('endBtn').addEventListener('click', () => {
  if (!game || !confirm('여기서 끝낼까요? 지금까지 쏜 기록만 저장돼요.')) return
  zeroQueue = []
  if (zeroing) cancelZero()
  range.abort()
  finishSquad(true)
})

// ---------- 스테이지 단계 띠 ----------
let lvBanner = null, bannerTimer = 0
// 단계가 바뀌는 순간만 가운데를 가로지르는 띠(약 2.5초). 다른 판정은 기록 띠 위 작은 알약 그대로
function banner(b) {
  const t = b.all ? '10단계 완주' : b.up ? `${b.n}단계 통과` : `${b.end}단계에서 멈춤`
  const next = b.up ? `${b.n + 1}단계로` : `${b.score}점${b.best ? ', 내 최고 기록' : ''}`
  const hits = b.res.filter(Boolean).length
  $('bnTitle').textContent = t
  $('bnNext').textContent = next
  $('bnSub').textContent = b.up ? `5개 중 ${hits}개 명중, 통과 보너스 +${stageBonus(b.n)}. 다음은 더 빠르고 빡빡해요` : b.all ? `마지막 단계까지 다 깼어요. 보너스 +${stageBonus(b.n)}` : `5개 중 ${hits}개 명중, ${b.need}개가 필요했어요`
  $('bnDots').replaceChildren(...b.res.map((h, i) => Object.assign(document.createElement('i'), { className: h ? 'o' : 'x', style: `animation-delay:${0.35 + i * 0.12}s` })))
  const el = $('banner')
  el.className = 'banner ' + (b.up || b.all ? 'up' : 'down')
  el.hidden = false; void el.offsetWidth; el.classList.add('show')
  b.up || b.all ? sound?.clear() : sound?.stop()
  clearTimeout(bannerTimer)
  bannerTimer = setTimeout(() => { el.hidden = true }, 2600)
}

// ---------- 화면 조각 ----------
let callTimer = 0
function callout(text, kind = '', ms = 0) {
  const c = $('call')
  c.textContent = text; c.className = 'call ' + kind; c.hidden = !text
  c.style.removeProperty('--combo')   // 연속 명중 크기가 다음 안내(탄착군 등)에 남지 않게
  void c.offsetWidth; c.classList.add('show')
  clearTimeout(callTimer)
  if (ms) callTimer = setTimeout(() => (c.hidden = true), ms)
}

// 왼쪽 위 알약: 스테이지는 지금 단계와 통과까지 남은 것, 나머지는 모드 이름
function modePill() {
  const a = game?.active && game.per.get(game.active)
  if (game?.duel) return $('pillMode').replaceChildren('1대1', Object.assign(document.createElement('span'), { textContent: `클레이 ${Math.min(game.duel.n + 1, settings.duelClays)} / ${settings.duelClays}` }))
  if (game && settings.mode === 'team') {
    const all = [...game.per.values()]
    return $('pillMode').replaceChildren('조별 대결', Object.assign(document.createElement('span'), { textContent: `${session.current()}조 맞힌 ${all.reduce((s, p) => s + p.hits, 0)} / ${all.reduce((s, p) => s + p.clays, 0)}` }))
  }
  const [m, ...rest] = settings.mode === 'stage' && a ? [`${a.run.state().stage}단계`, `맞힌 ${a.run.progress().hits} / 5, ${a.run.progress().need}개면 통과`] : modeLabel(settings).split(' ')
  $('pillMode').replaceChildren(m, ...(rest.length ? [Object.assign(document.createElement('span'), { textContent: rest.join(' ') })] : []))
}

function renderCard() {
  if (!game) return
  modePill()
  const card = $('card')
  card.style.gridTemplateColumns = `repeat(${Math.max(5, game.order.length)}, 1fr) 13cqw`
  const cells = game.order.map((sid) => {
    const p = game.per.get(sid), st = document.createElement('div')
    st.className = 'st' + (sid === game.active ? ' now' : '') + (game.duel ? ' ' + TINT[game.duel.pair.indexOf(sid)] : '') + (session.statusOf(sid) === 'done' ? ' fin' : '')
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
  if (game.duel) { const [x, y] = game.duel.pair.map((s) => game.per.get(s).hits); n.append(`${x} : ${y}`); t.textContent = '파랑 : 빨강' }
  else if (a && settings.mode === 'stage') { n.append(String(a.run.state().score), Object.assign(document.createElement('small'), { textContent: '점' })); t.textContent = `${nameOf(game.active)} ${a.run.state().stage}단계` }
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
}
// 화면 상태(F 키): 화면마다 조준 느낌이 다를 때 원인을 숫자로 가른다
let frames = 0, lastAimAt = 0
const aimGaps = []
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
setInterval(() => {
  const fps = frames; frames = 0
  if ($('meter').hidden) return
  const via = link?.modeOf(session?.peerOf(aimOwner ?? '')) === 'direct' ? '직접' : '중계'
  $('meter').textContent = `초당 그림 ${fps} · 폰 신호 간격 ${aimGaps.length ? Math.round(median(aimGaps)) + 'ms' : '-'} · ${via} 지연 ${rtts.length ? Math.round(median(rtts) / 2) + 'ms' : '-'}`
}, 1000)
if (local) $('meter').hidden = false
addEventListener('keydown', (e) => { if ((e.key === 'f' || e.key === 'F' || e.key === 'ㄹ') && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) $('meter').hidden = !$('meter').hidden })
setInterval(() => {
  const peer = aimOwner && session?.peerOf(aimOwner)
  if (!peer || !link) return
  pingId = (pingId + 1) % 10000
  pingSent.set(pingId, performance.now())
  link.send(peer, { t: 'ping', id: pingId })
}, 1000)

renderHome()
// 한 프레임에서 오류가 나도 수업 중 화면이 멈추지 않게 다음 프레임을 먼저 예약한다
// 총열이 조준을 따라 돌고, 쏘면 튀었다가 돌아온다: 폰 움직임이 화면 속 총과 이어지게
let recoil = 0, lastT = 0
const gun = document.querySelector('.gun'), cv = $('cv')
function moveGun(t) {
  const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t
  recoil *= Math.exp(-dt / 0.12)
  if (!zeroing && (stage.dataset.s !== 'game' || game?.duel)) { gun.style.translate = gun.style.rotate = ''; return }
  const p = gunPose(range.aimPx(0))
  gun.style.translate = `${((p.x - 960) / 19.2).toFixed(2)}% ${((p.y - 1080) / 10.8 + recoil * 5).toFixed(2)}%`
  gun.style.rotate = `${((p.rot * 180) / Math.PI - recoil * 1.5).toFixed(2)}deg`
}
// 총구 자리: moveGun이 총 그림을 옮기고 돌린 만큼 따라간다. 1대1은 총 그림이 없어 화면 아래 좌우에서 나온다
function muzzleBlast(k = 0) {
  let x = cv.width * (k ? 0.7 : 0.3), y = cv.height
  if (zeroing || !game?.duel) {
    const p = gunPose(range.aimPx(0))
    x = p.x + 371 * Math.sin(p.rot); y = p.y - 371 * Math.cos(p.rot)
  }
  range.blast(x, y, sky.weather() === '야간' ? 0.4 : 0.85)
}
const frame = (t) => { requestAnimationFrame(frame); frames++; range.tick(t); moveGun(t) }
requestAnimationFrame(frame)
