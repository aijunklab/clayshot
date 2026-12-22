// 핸드폰 ↔ 큰 화면 메시지. 같은 방 코드를 아는 누구나 보낼 수 있으니 받는 쪽은 반드시 여기를 거친다
const num = (x, max) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= max
const seqOk = (s) => Number.isInteger(s) && s >= 0 && s <= 9999
const PHASES = ['calib', 'zero', 'wait', 'aim', 'pull', 'flying']
const str = (s, max) => typeof s === 'string' && s.length <= max
const rosterItem = (x) => x && str(x.id, 12) && str(x.label, 30) && typeof x.taken === 'boolean'

const shapes = {
  aim: (m) => num(m.yaw, Math.PI) && num(m.pitch, Math.PI) && { yaw: m.yaw, pitch: m.pitch },
  calib: () => ({}),
  ready: () => ({}),
  fire: (m) => seqOk(m.seq) && { seq: m.seq },
  ping: (m) => seqOk(m.id) && { id: m.id },
  pong: (m) => seqOk(m.id) && { id: m.id },
  result: (m) => seqOk(m.seq) && typeof m.hit === 'boolean' && typeof m.smoke === 'boolean' && { seq: m.seq, hit: m.hit, smoke: m.smoke },
  roster: (m) => str(m.cls, 20) && Array.isArray(m.list) && m.list.length <= 60 && m.list.every(rosterItem) && { cls: m.cls, list: m.list.map(({ id, label, taken }) => ({ id, label, taken })) },
  pick: (m) => str(m.id, 12) && { id: m.id },
  seat: (m) => str(m.name, 20) && str(m.squad, 1) && (m.pad === null || (Number.isInteger(m.pad) && m.pad >= 1 && m.pad <= 6)) && typeof m.turn === 'boolean' && str(m.note, 40) &&
    { name: m.name, squad: m.squad, pad: m.pad, turn: m.turn, note: m.note },
  state: (m) => PHASES.includes(m.phase) && { phase: m.phase },
}

export function sanitizeMessage(raw) {
  if (!raw || typeof raw !== 'object' || !Object.hasOwn(shapes, raw.t)) return null
  const body = shapes[raw.t](raw)
  return body ? { t: raw.t, ...body } : null
}
