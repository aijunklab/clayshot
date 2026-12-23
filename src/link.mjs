// 핸드폰 ↔ 큰 화면 연결. WebRTC 직접 연결을 먼저 시도하고, 열리지 않으면 Firebase 경로를 중계로 쓴다
// signal: { write(path, v), push(path, v), remove(path), watch(path, cb) -> 구독 해제 }
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
// 학교 랜선 PC와 LTE 폰은 직접 못 붙는다: Cloudflare 중계(TURN, 서울 근처)를 키 발급 Worker에서 받아 쓴다
export const TURN_URL = 'https://clayshot-1.jun2ok99.workers.dev'
export async function loadIce(url = TURN_URL, fetchFn = globalThis.fetch) {
  if (!url) return false
  try {
    const r = await fetchFn(url, { signal: AbortSignal.timeout(3000) })
    const list = (await r.json()).iceServers
    if (!Array.isArray(list) || !list.length) return false
    ICE.iceServers = [...ICE.iceServers, ...list]
    return true
  } catch { return false }   // 못 받으면 지금처럼 STUN + Firebase 중계로 간다
}
export const rtcFactory = () => new RTCPeerConnection(ICE)

// 목록 경로에서 처음 보는 항목만 넘긴다
function newItems(seen, list, fn) {
  for (const [k, v] of Object.entries(list || {})) if (!seen.has(k)) { seen.add(k); fn(v) }
}

const channelsOf = (pc) => ({
  aim: pc.createDataChannel('aim', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 }),
  ctl: pc.createDataChannel('ctl', { negotiated: true, id: 1 }),
})
const parse = (e) => { try { return JSON.parse(e.data) } catch { return null } }

export function phoneLink({ code, peerId, signal, rtc = rtcFactory, onMessage, onMode, setTimer = setTimeout, timeoutMs = 5000 }) {
  const base = `clayshot/${code}`
  const me = `${base}/peers/${peerId}`
  const relay = `${base}/relay/${peerId}`
  let mode = null
  const offs = []
  const pc = rtc()
  const ch = channelsOf(pc)
  // 연결이 잡히기 전에 누른 버튼(영점·콜·발사)은 버리지 않고 연결되는 순간 보낸다
  const pending = []
  const setMode = (m) => { if (mode !== m) { mode = m; onMode(m); pending.splice(0).forEach((msg) => api.send(msg)) } }
  // 큰 화면은 직접 연결이 열리기 전엔 중계로 보낸다(접속하자마자 보내는 명단 등). 그래서 중계 수신은 처음부터 켜 둔다
  const listenRelay = () => { const seen = new Set(); offs.push(signal.watch(`${relay}/down`, (l) => newItems(seen, l, onMessage))) }
  const useRelay = () => setMode('relay')

  for (const c of Object.values(ch)) c.onmessage = (e) => { const m = parse(e); if (m) onMessage(m) }
  ch.ctl.onopen = () => setMode('direct')
  // 화면이 꺼지면 직접 연결이 끊긴다: 끊긴 채로 두면 총이 먹통이 되므로 바로 중계로 넘어간다
  ch.ctl.onclose = () => useRelay()
  pc.onicecandidate = (e) => e.candidate && signal.push(`${me}/iceP`, e.candidate.toJSON())

  ;(async () => {
    await signal.remove(me)
    await signal.remove(relay)   // 지난 접속의 중계 메시지가 다시 재생되지 않게
    listenRelay()
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    await signal.write(`${me}/offer`, { type: offer.type, sdp: offer.sdp, at: Date.now() })
    let answered = false
    const seenIce = new Set()
    offs.push(signal.watch(`${me}/answer`, (a) => { if (a && !answered) { answered = true; pc.setRemoteDescription(a) } }))
    offs.push(signal.watch(`${me}/iceH`, (l) => newItems(seenIce, l, (c) => pc.addIceCandidate(c).catch(() => {}))))
  })()

  setTimer(() => { if (mode !== 'direct') useRelay() }, timeoutMs)

  const api = {
    send(msg) {
      if (!mode) { if (msg.t !== 'aim') pending.push(msg); return }
      if (mode === 'direct') {
        const c = msg.t === 'aim' ? ch.aim : ch.ctl
        if (c.readyState === 'open') c.send(JSON.stringify(msg))
      } else if (mode === 'relay') {
        if (msg.t === 'aim') signal.write(`${relay}/up/aim`, msg)   // 조준은 최신 값만 의미 있다: 덮어쓴다
        else signal.push(`${relay}/up/ev`, msg)
      }
    },
    mode: () => mode,
    close() { offs.forEach((f) => f()); pc.close() },
  }
  return api
}

export function hostLink({ code, signal, rtc = rtcFactory, onPeer, onMessage }) {
  const base = `clayshot/${code}`
  const peers = new Map()   // peerId → { at, pc, ch, offs, direct }
  signal.write(`${base}/host`, { at: Date.now() })

  function connect(id, offer) {
    const old = peers.get(id)
    if (old) { old.pcOffs.forEach((f) => f()); old.pc.close() }
    const pc = rtc()
    const ch = channelsOf(pc)
    const p = old || { relayOffs: [], direct: false }
    Object.assign(p, { sdp: offer.sdp, pc, ch, pcOffs: [], direct: false })
    peers.set(id, p)
    for (const c of Object.values(ch)) c.onmessage = (e) => { const m = parse(e); if (m) onMessage(id, m) }
    ch.ctl.onopen = () => { p.direct = true }
    ch.ctl.onclose = () => { p.direct = false }
    pc.onicecandidate = (e) => e.candidate && signal.push(`${base}/peers/${id}/iceH`, e.candidate.toJSON())
    ;(async () => {
      await pc.setRemoteDescription({ type: offer.type, sdp: offer.sdp })
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      await signal.write(`${base}/peers/${id}/answer`, { type: answer.type, sdp: answer.sdp })
      const seenIce = new Set()
      p.pcOffs.push(signal.watch(`${base}/peers/${id}/iceP`, (l) => newItems(seenIce, l, (c) => pc.addIceCandidate(c).catch(() => {}))))
    })()
    if (!old) {
      const seen = new Set()
      let lastAim = null
      p.relayOffs.push(signal.watch(`${base}/relay/${id}/up`, (up) => {
        if (!up) return
        if (up.aim && JSON.stringify(up.aim) !== lastAim) { lastAim = JSON.stringify(up.aim); onMessage(id, up.aim) }
        newItems(seen, up.ev, (m) => onMessage(id, m))
      }))
    }
    onPeer(id)   // 다시 붙은 핸드폰(새로고침 등)도 화면을 처음부터 그리도록 매번 알린다
  }

  const off = signal.watch(`${base}/peers`, (all) => {
    for (const [id, v] of Object.entries(all || {})) {
      if (id.length > 24 || !v?.offer?.sdp) continue
      if (peers.get(id)?.sdp !== v.offer.sdp) connect(id, v.offer)   // 같은 밀리초에 다시 붙어도 새 접속으로 본다
    }
  })

  return {
    send(id, msg) {
      const p = peers.get(id)
      if (!p) return
      if (p.direct) {
        const c = msg.t === 'aim' ? p.ch.aim : p.ch.ctl
        if (c.readyState === 'open') return c.send(JSON.stringify(msg))
      }
      signal.push(`${base}/relay/${id}/down`, msg)
    },
    modeOf: (id) => (peers.get(id)?.direct ? 'direct' : 'relay'),
    async close() {
      off()
      for (const p of peers.values()) { p.pcOffs.forEach((f) => f()); p.relayOffs.forEach((f) => f()); p.pc.close() }
      // 방 자체는 규칙상 4시간 뒤에만 지울 수 있다(아무나 수업 중인 방을 지우지 못하게). 사수 데이터만 지운다
      for (const id of peers.keys()) await Promise.all([signal.remove(`${base}/peers/${id}`), signal.remove(`${base}/relay/${id}`)])
    },
  }
}
