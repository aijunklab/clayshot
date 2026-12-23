// 핸드폰 ↔ 큰 화면 메시지. 같은 방 코드를 아는 누구나 보낼 수 있으니 받는 쪽은 반드시 여기를 거친다
const num = (x, max) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= max
const seqOk = (s) => Number.isInteger(s) && s >= 0 && s <= 9999
export const TINTS = ['blue', 'red']
const PHASES = ['calib', 'zero', 'wait', 'aim', 'pull', 'flying']
const str = (s, max) => typeof s === 'string' && s.length <= max
// 그래프 점: 날짜 '12.1', 명중률 0~100, 난이도 글자. 폰이 SVG 문자열로 그리니 모양을 꽉 막는다
const dayItem = (x) => x && typeof x.d === 'string' && /^\d{1,2}\.\d{1,2}$/.test(x.d) && Number.isInteger(x.r) && x.r >= 0 && x.r <= 100 && ['입문', '쉬움', '보통', '어려움', '평가'].includes(x.l)
const bestItem = (x) => x && str(x.k, 12) && str(x.v, 12) && str(x.d, 12)
export const MISS = ['behind', 'ahead', 'high', 'low', 'left', 'right']   // 클레이 기준 산탄이 지나간 쪽
const rosterItem = (x) => x && str(x.id, 12) && str(x.label, 30) && typeof x.taken === 'boolean'

const shapes = {
  aim: (m) => num(m.yaw, Math.PI) && num(m.pitch, Math.PI) && { yaw: m.yaw, pitch: m.pitch },
  calib: () => ({}),
  ready: () => ({}),
  // 다시 붙은 폰에게: 영점 아직 갖고 있니? / 응·아니
  zq: () => ({}),
  za: (m) => typeof m.ok === 'boolean' && { ok: m.ok },
  fire: (m) => seqOk(m.seq) && { seq: m.seq },
  ping: (m) => seqOk(m.id) && { id: m.id },
  pong: (m) => seqOk(m.id) && { id: m.id },
  result: (m) => seqOk(m.seq) && typeof m.hit === 'boolean' && typeof m.smoke === 'boolean' && (m.miss === undefined || MISS.includes(m.miss)) &&
    { seq: m.seq, hit: m.hit, smoke: m.smoke, ...(m.miss ? { miss: m.miss } : {}) },
  coach: (m) => str(m.name, 20) && Array.isArray(m.items) && m.items.length <= 3 && m.items.every((x) => str(x, 24)) && { name: m.name, items: [...m.items] },
  cv: (m) => Array.isArray(m.v) && m.v.length <= 3 && m.v.every((x) => typeof x === 'boolean') && { v: [...m.v] },
  roster: (m) => str(m.cls, 20) && Array.isArray(m.list) && m.list.length <= 60 && m.list.every(rosterItem) && { cls: m.cls, list: m.list.map(({ id, label, taken }) => ({ id, label, taken })) },
  pick: (m) => str(m.id, 12) && { id: m.id },
  seat: (m) => str(m.name, 20) && str(m.squad, 1) && (m.pad === null || (Number.isInteger(m.pad) && m.pad >= 1 && m.pad <= 6)) && typeof m.turn === 'boolean' && str(m.note, 40) &&
    { name: m.name, squad: m.squad, pad: m.pad, turn: m.turn, note: m.note },
  me: (m) => (m.coach === undefined || str(m.coach, 60)) && str(m.head, 30) && str(m.big, 8) && str(m.sub, 60) && Array.isArray(m.days) && m.days.length <= 20 && m.days.every(dayItem) && Array.isArray(m.bests) && m.bests.length <= 3 && m.bests.every(bestItem) &&
    { ...(m.coach ? { coach: m.coach } : {}), head: m.head, big: m.big, sub: m.sub, days: m.days.map(({ d, r, l }) => ({ d, r, l })), bests: m.bests.map(({ k, v, d }) => ({ k, v, d })) },
  unpick: () => ({}),
  // 관전 예측: 기다리는 학생이 지금 사수가 맞힐지 고른다(점수는 이번 수업에만, 저장 안 함)
  guess: (m) => str(m.name, 20) && Number.isInteger(m.pad) && m.pad >= 1 && m.pad <= 6 && Number.isInteger(m.pts) && m.pts >= 0 && m.pts <= 99990 && { name: m.name, pad: m.pad, pts: m.pts },
  gclose: () => ({}),
  g: (m) => typeof m.v === 'boolean' && { v: m.v },
  gres: (m) => str(m.name, 20) && typeof m.hit === 'boolean' && (m.ok === null || typeof m.ok === 'boolean') && [m.pts, m.right, m.n].every((x) => Number.isInteger(x) && x >= 0 && x <= 99990) && (m.top === undefined || (str(m.top, 20) && Number.isInteger(m.tp) && m.tp >= 0 && m.tp <= 99990)) &&
    { name: m.name, hit: m.hit, ok: m.ok, pts: m.pts, right: m.right, n: m.n, ...(m.top ? { top: m.top, tp: m.tp } : {}) },
  stage: (m) => Number.isInteger(m.n) && m.n >= 1 && m.n <= 10 && typeof m.ok === 'boolean' && { n: m.n, ok: m.ok },
  // load: 탄부터 넣고 총을 닫는다
  // 1대1: shots = 클레이당 발 수, tint = 내 조준점 색
  state: (m) => PHASES.includes(m.phase) && (m.shots === undefined || [1, 2].includes(m.shots)) && (m.tint === undefined || TINTS.includes(m.tint)) && (m.load === undefined || m.load === true) &&
    { phase: m.phase, ...(m.shots ? { shots: m.shots } : {}), ...(m.tint ? { tint: m.tint } : {}), ...(m.load ? { load: true } : {}) },
}

export function sanitizeMessage(raw) {
  if (!raw || typeof raw !== 'object' || !Object.hasOwn(shapes, raw.t)) return null
  const body = shapes[raw.t](raw)
  return body ? { t: raw.t, ...body } : null
}
