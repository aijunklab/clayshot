// 테스트용 메모리 Firebase: 경로 트리 + 경로 구독
export function createFakeSignal() {
  const root = {}
  const subs = []
  let n = 0
  const parts = (p) => p.split('/').filter(Boolean)
  const get = (p) => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), root)
  const notify = (p) => { for (const s of subs) if (p.startsWith(s.path) || s.path.startsWith(p)) s.cb(structuredClone(get(s.path)) ?? null) }
  const setAt = (p, v) => {
    const ks = parts(p); let o = root
    for (const k of ks.slice(0, -1)) o = o[k] ??= {}
    if (v === null) delete o[ks.at(-1)]; else o[ks.at(-1)] = structuredClone(v)
    notify(p)
  }
  return {
    root,
    write: async (p, v) => setAt(p, v),
    push: async (p, v) => setAt(`${p}/k${String(n++).padStart(6, '0')}`, v),
    remove: async (p) => setAt(p, null),
    watch(path, cb) { const s = { path, cb }; subs.push(s); cb(structuredClone(get(path)) ?? null); return () => subs.splice(subs.indexOf(s), 1) },
  }
}

// 직접 연결이 끝내 열리지 않는 가짜 RTCPeerConnection (학교 와이파이 차단 상황)
export function deadRtc() {
  return {
    createDataChannel: () => ({ readyState: 'connecting', send() {}, close() {} }),
    createOffer: async () => ({ type: 'offer', sdp: 'o' + Math.random() }),   // 실제 offer처럼 매번 다르다
    createAnswer: async () => ({ type: 'answer', sdp: 'a' }),
    setLocalDescription: async () => {},
    setRemoteDescription: async () => {},
    addIceCandidate: async () => {},
    close() {},
  }
}

export const tick = () => new Promise((r) => setTimeout(r, 0))

// 열렸다가 닫히는 가짜 연결 (핸드폰 화면 꺼짐). 채널을 밖에서 열고 닫을 수 있다
export function controllableRtc() {
  const made = []
  const factory = () => {
    const chans = {}
    const pc = {
      chans,
      createDataChannel: (label) => (chans[label] = { label, readyState: 'connecting', sent: [], send(d) { this.sent.push(JSON.parse(d)) }, close() {} }),
      createOffer: async () => ({ type: 'offer', sdp: 'o' + Math.random() }),   // 실제 offer처럼 매번 다르다
      createAnswer: async () => ({ type: 'answer', sdp: 'a' }),
      setLocalDescription: async () => {}, setRemoteDescription: async () => {}, addIceCandidate: async () => {}, close() {},
      open() { for (const c of Object.values(chans)) { c.readyState = 'open'; c.onopen?.() } },
      drop() { for (const c of Object.values(chans)) { c.readyState = 'closed'; c.onclose?.() } },
    }
    made.push(pc)
    return pc
  }
  return { factory, made }
}
