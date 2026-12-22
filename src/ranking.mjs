// 순위: 스테이지 모드 점수로만 매긴다 (연습·평가는 조건이 달라 섞지 않는다)
export function weekStart(now) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

function bests(records, grade, since) {
  const m = new Map()
  for (const r of records) {
    if (r.mode !== 'stage' || r.grade !== grade || r.at < since) continue
    const cur = m.get(r.sid)
    if (!cur || r.score > cur.best) m.set(r.sid, { sid: r.sid, name: r.name, cls: r.cls, best: r.score })
  }
  return [...m.values()]
}

// 동점은 같은 순위 (1, 1, 3)
const ranked = (list, key) => list.map((x, i) => ({ ...x, rank: i > 0 && list[i - 1][key] === x[key] ? null : i + 1 }))
  .map((x, i, a) => ({ ...x, rank: x.rank ?? a.slice(0, i).reverse().find((y) => y.rank)?.rank }))

export function personRanking(records, { grade, since = 0 }) {
  const list = bests(records, grade, since).sort((a, b) => b.best - a.best || a.sid.localeCompare(b.sid))
  return ranked(list, 'best')
}

export function classRanking(records, { grade, since = 0 }) {
  const m = new Map()
  for (const b of bests(records, grade, since)) { const c = m.get(b.cls) ?? { cls: b.cls, sum: 0, n: 0 }; c.sum += b.best; c.n++; m.set(b.cls, c) }
  const list = [...m.values()].map(({ cls, sum, n }) => ({ cls, avg: Math.round((sum / n) * 10) / 10, n })).sort((a, b) => b.avg - a.avg || a.cls - b.cls)
  return ranked(list, 'avg')
}
