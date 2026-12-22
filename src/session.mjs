// 한 반 수업의 진행: 누가 어떤 이름을 골랐는지, 지금 조, 사대, 영점 대기, 차례
// 모두 큰 화면에서만 돈다. 핸드폰이 보낸 이름 선택은 여기서 이 반 명단과 대조한다
import { squadsOf } from './roster.mjs'

export function createSession({ students, stations = 5 }) {
  const byId = new Map(students.map((s) => [s.id, s]))
  const peerBySid = new Map(), sidByPeer = new Map()
  const status = new Map()   // sid → 'zeroing' | 'ready' | 'done' (현재 조만)
  const order = squadsOf(students)
  let cur = 0, lineup = null   // lineup: 1대1처럼 교사가 고른 학생들. 있으면 조 대신 이들이 사대에 선다(고른 순서대로)

  const current = () => order[cur] ?? ''
  const isCurrent = (sid) => (lineup ? lineup.includes(sid) : byId.get(sid)?.squad === current())
  const members = () => (lineup ? lineup.map((id) => byId.get(id)).filter(Boolean) : students.filter((s) => s.squad === current()).sort((a, b) => a.no - b.no))
  function restart() { status.clear(); for (const s of members()) if (peerBySid.has(s.id)) status.set(s.id, 'zeroing') }

  function release(sid) { const p = peerBySid.get(sid); if (p) sidByPeer.delete(p); peerBySid.delete(sid); status.delete(sid) }

  return {
    pick(peerId, sid) {
      const st = byId.get(sid)
      if (!st) return { ok: false, why: 'unknown' }
      const owner = peerBySid.get(sid)
      if (owner && owner !== peerId) return { ok: false, why: 'taken' }
      const prev = sidByPeer.get(peerId)
      if (prev && prev !== sid) release(prev)
      peerBySid.set(sid, peerId); sidByPeer.set(peerId, sid)
      if (isCurrent(sid) && !status.has(sid)) status.set(sid, 'zeroing')
      return { ok: true, student: st }
    },
    unpick: release,
    // 폰을 바꿔 들어옴(교사 허락): 영점·차례 상태는 두고 연결만 새 폰으로
    transfer(sid, peerId) {
      if (!byId.has(sid)) return
      const old = peerBySid.get(sid), prev = sidByPeer.get(peerId)
      if (prev && prev !== sid) release(prev)
      if (old) sidByPeer.delete(old)
      peerBySid.set(sid, peerId); sidByPeer.set(peerId, sid)
    },
    rejoin: () => {},   // 고른 이름은 peerId에 묶여 있어 그대로 남는다
    studentOf: (peerId) => byId.get(sidByPeer.get(peerId)) ?? null,
    peerOf: (sid) => peerBySid.get(sid) ?? null,
    squads: () => [...order],
    current,
    isCurrent,
    nextLabel: () => order[(cur + 1) % order.length] ?? '',
    next() {
      cur = (cur + 1) % Math.max(1, order.length)
      restart()
      return current()
    },
    // 이미 고른 학생은 영점 상태를 그대로 둔다(한 명만 바꿔도 남은 선수는 다시 안 맞춘다)
    setLineup(ids) {
      const keep = new Map(status)
      lineup = ids ? ids.filter((id) => byId.has(id)) : null
      restart()
      for (const s of members()) if (keep.has(s.id) && status.has(s.id)) status.set(s.id, keep.get(s.id) === 'done' ? 'ready' : keep.get(s.id))
    },
    lineup: () => lineup,
    pads: () => members().map((s, i) => ({ pad: i + 1, sid: peerBySid.has(s.id) ? s.id : null, name: s.name, sno: `${s.grade}${s.cls}${String(s.no).padStart(2, '0')}`, status: peerBySid.has(s.id) ? status.get(s.id) ?? 'zeroing' : 'empty' })),
    stations: () => stations,
    setZeroing(sid, on) { if (status.has(sid) && status.get(sid) !== 'done') status.set(sid, on ? 'zeroing' : 'ready') },
    setDone(sid) { if (status.has(sid)) status.set(sid, 'done') },
    again() { for (const [sid, v] of status) if (v === 'done') status.set(sid, 'ready') },
    statusOf: (sid) => status.get(sid) ?? null,
    canStart() { const v = [...status.values()]; return !v.includes('zeroing') && v.includes('ready') },
    turnOrder: () => members().filter((s) => status.get(s.id) === 'ready').map((s) => s.id),
    joinedCount: () => peerBySid.size,
    total: () => students.length,
  }
}
