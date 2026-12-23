// 학생 한 명의 성장: 날짜별 명중률(연습·평가 합침), 최고 기록. 큰 화면과 폰이 같은 그래프를 그린다
// 연속 명중: 이 학생이 마지막으로 놓친 뒤 몇 개를 이어 맞혔나
export const comboOf = (res) => res.length - 1 - res.lastIndexOf(false)
export const LEVEL_KO = { intro: '입문', easy: '쉬움', normal: '보통', hard: '어려움', eval: '평가' }
const pad = (n) => String(n).padStart(2, '0')
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const short = (k) => `${Number(k.slice(5, 7))}.${Number(k.slice(8))}`
const shooting = (x) => (x.mode === 'practice' || x.mode === 'eval') && x.clays > 0

function byDay(list) {
  const m = new Map()
  for (const x of list) {
    const k = dayKey(x.at), d = m.get(k) ?? { k, clays: 0, hits: 0, lv: {} }
    const l = x.mode === 'eval' ? 'eval' : x.level
    d.clays += x.clays; d.hits += x.hits; d.lv[l] = (d.lv[l] ?? 0) + x.clays
    m.set(k, d)
  }
  return [...m.values()].sort((a, b) => (a.k < b.k ? -1 : 1))
}

export function growthOf(records, sid) {
  const mine = records.filter((x) => x.sid === sid)
  const all = byDay(mine.filter(shooting)).map((d) => ({
    d: short(d.k), r: Math.round((100 * d.hits) / d.clays),
    l: LEVEL_KO[Object.entries(d.lv).sort((a, b) => b[1] - a[1])[0][0]] ?? '보통', hits: d.hits, clays: d.clays,
  }))
  const best = all.reduce((b, x) => (!b || x.r >= b.r ? { r: x.r, d: x.d } : b), null)
  const st = mine.filter((x) => x.mode === 'stage').reduce((b, x) => (!b || x.score >= b.score ? x : b), null)
  const ev = mine.filter((x) => x.mode === 'eval' && x.clays > 0).at(-1)
  return {
    days: all.slice(-20), best,
    stage: st ? { s: st.score, d: short(dayKey(st.at)) } : null,
    evalLast: ev ? { hits: ev.hits, clays: ev.clays, d: short(dayKey(ev.at)) } : null,
  }
}

// 오늘 이전, 같은 모드로 쏜 마지막 날의 명중률(%)
export function prevDayRate(records, sid, mode, now) {
  const today = dayKey(now)
  const d = byDay(records.filter((x) => x.sid === sid && x.mode === mode && shooting(x) && dayKey(x.at) < today)).at(-1)
  return d ? Math.round((100 * d.hits) / d.clays) : null
}

// 외부 라이브러리 없이 SVG 문자열로. days의 d·l은 정해진 글자만 오니(protocol에서 거름) 그대로 넣는다
export function chartSvg(days, w = 320, h = 190, fs = 13) {
  if (!days.length) return ''
  const pl = fs * 2.6, pr = fs * 1.2, pt = fs * 1.6, pb = fs * 2.2, n = days.length
  const x = (i) => (n === 1 ? (pl + w - pr) / 2 : pl + (i * (w - pl - pr)) / (n - 1)), y = (v) => pt + ((100 - v) * (h - pt - pb)) / 100
  const every = Math.ceil(n / 10)   // 날짜 글자가 겹치지 않게 솎는다
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="날짜별 명중률" style="display:block;font-family:inherit">`
  for (const v of [0, 50, 100]) s += `<line x1="${pl}" x2="${w - pr}" y1="${y(v)}" y2="${y(v)}" stroke="#ececea"/><text x="${pl - 6}" y="${y(v) + fs * 0.35}" font-size="${fs * 0.85}" fill="#999" text-anchor="end">${v}%</text>`
  if (n > 1) s += `<polyline fill="none" stroke="#151514" stroke-width="${fs * 0.16}" stroke-linejoin="round" points="${days.map((p, i) => `${x(i)},${y(p.r)}`).join(' ')}"/>`
  days.forEach((p, i) => {
    const last = i === n - 1, ev = p.l === '평가', hot = last || ev
    s += `<circle cx="${x(i)}" cy="${y(p.r)}" r="${fs * (last ? 0.42 : 0.3)}" fill="${hot ? '#f26a1b' : '#fff'}" stroke="${hot ? '#f26a1b' : '#151514'}" stroke-width="${fs * 0.14}"/>`
    s += `<text x="${x(i)}" y="${y(p.r) - fs * 0.75}" font-size="${fs * 0.72}" fill="${ev ? '#f26a1b' : '#888'}" text-anchor="middle" font-weight="${ev ? 700 : 500}">${p.l}</text>`
    if (last || (n - 1 - i) % every === 0) s += `<text x="${x(i)}" y="${h - fs * 0.6}" font-size="${fs * 0.78}" fill="#888" text-anchor="middle">${p.d}</text>`
  })
  return s + '</svg>'
}
