// 개발용 signal: 같은 브라우저의 탭끼리 localStorage로 주고받는다 (주소 뒤에 ?local). Firebase 없이 연결 흐름을 시험하려고 둔다
const KEY = 'clayshot-local-signal'
export function createLocalSignal() {
  const subs = []
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{}')
  const parts = (p) => p.split('/').filter(Boolean)
  const get = (root, p) => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), root)
  const notifyAll = () => { const root = load(); for (const s of subs) s.cb(get(root, s.path) ?? null) }
  const setAt = (p, v) => {
    const root = load(); const ks = parts(p); let o = root
    for (const k of ks.slice(0, -1)) o = o[k] ??= {}
    if (v === null) delete o[ks.at(-1)]; else o[ks.at(-1)] = v
    localStorage.setItem(KEY, JSON.stringify(root))
    notifyAll()
  }
  addEventListener('storage', (e) => e.key === KEY && notifyAll())
  let n = 0
  return {
    write: async (p, v) => setAt(p, v),
    push: async (p, v) => setAt(`${p}/${Date.now().toString(36)}${(n++).toString(36).padStart(4, '0')}${Math.random().toString(36).slice(2, 5)}`, v),
    remove: async (p) => setAt(p, null),
    watch(path, cb) { const s = { path, cb }; subs.push(s); cb(get(load(), path) ?? null); return () => subs.splice(subs.indexOf(s), 1) },
    removeOnDisconnect() {},
  }
}
