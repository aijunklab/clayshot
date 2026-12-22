// 반 명단. 교사가 엑셀·나이스 명렬표를 붙여 넣는다: 학년 반 번호 이름 [조]
const SQUADS = 'ABCDEF'
const PER_SQUAD = 5
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi

function valid(s) {
  return s && typeof s === 'object' && intIn(s.grade, 1, 6) && intIn(s.cls, 1, 30) && intIn(s.no, 1, 99) &&
    typeof s.name === 'string' && s.name.trim().length >= 1 && s.name.trim().length <= 20 && typeof s.squad === 'string' && SQUADS.includes(s.squad) && s.squad.length === 1
}
const make = (grade, cls, no, name, squad) => ({ id: `${grade}-${cls}-${no}`, grade, cls, no, name: name.trim(), squad })

export function sanitizeRoster(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set(), out = []
  for (const s of raw) {
    if (!valid(s)) continue
    const st = make(s.grade, s.cls, s.no, s.name, s.squad)
    if (seen.has(st.id)) continue
    seen.add(st.id); out.push(st)
  }
  return out
}

export function parseRoster(text) {
  const rows = [], errors = []
  String(text ?? '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return
    const f = line.trim().split(/[\t,]+|\s+/).map((x) => x.trim()).filter(Boolean)
    if (i === 0 && f[0] === '학년') return
    const [g, c, n, name, sq] = f
    const grade = Number(g), cls = Number(c), no = Number(n)
    const squad = sq?.toUpperCase()
    if (!intIn(grade, 1, 6) || !intIn(cls, 1, 30) || !intIn(no, 1, 99) || !name || name.length > 20 || (squad && !(squad.length === 1 && SQUADS.includes(squad)))) {
      errors.push(`${i + 1}번째 줄: "${line.trim().slice(0, 30)}" — 학년 반 번호 이름 [조] 순서로 써 주세요`)
      return
    }
    rows.push({ grade, cls, no, name, squad })
  })
  // 조를 안 쓴 학생은 반마다 번호순으로 5명씩 A, B, C…
  const counter = new Map()
  const auto = rows.filter((r) => !r.squad).sort((a, b) => a.grade - b.grade || a.cls - b.cls || a.no - b.no)
  for (const r of auto) {
    const k = `${r.grade}-${r.cls}`, n = counter.get(k) ?? 0
    counter.set(k, n + 1)
    r.squad = SQUADS[Math.min(SQUADS.length - 1, Math.floor(n / PER_SQUAD))]
  }
  return { students: sanitizeRoster(rows.map((r) => make(r.grade, r.cls, r.no, r.name, r.squad))), errors }
}

export function classesOf(students) {
  const m = new Map()
  for (const s of students) { if (!m.has(s.grade)) m.set(s.grade, new Set()); m.get(s.grade).add(s.cls) }
  return [...m].sort((a, b) => a[0] - b[0]).map(([grade, set]) => ({ grade, classes: [...set].sort((a, b) => a - b) }))
}

export const studentsOf = (students, grade, cls) => students.filter((s) => s.grade === grade && s.cls === cls).sort((a, b) => a.no - b.no)

export const squadsOf = (list) => [...new Set(list.map((s) => s.squad))].sort()

// 한 반 편집 칸에 붙여 넣은 글: "번호 이름 [조]", "이름"만, 또는 "학년 반 번호 이름 [조]" 모두 받는다
export function parseClassLines(text) {
  const out = []
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const f = line.trim().split(/[\t,]+|\s+/).filter(Boolean)
    if (!f.length || f.includes('이름')) continue
    const nums = f.findIndex((x) => !/^\d+$/.test(x))
    if (nums < 0) continue
    const no = nums >= 3 ? Number(f[2]) : nums >= 1 ? Number(f[0]) : (out.at(-1)?.no ?? 0) + 1
    const sq = (f[nums + 1] ?? '').toUpperCase()
    out.push({ no, name: f[nums].slice(0, 20), squad: sq.length === 1 && SQUADS.includes(sq) ? sq : '' })
  }
  return out
}

// k개 조로 고르게(앞 조가 1명 더). rand를 주면 섞어서, 없으면 번호순. 줄 순서는 그대로 둔다
export function autoSquads(rows, k = Math.ceil(rows.length / PER_SQUAD), rand = null) {
  const n = rows.length
  k = Math.max(1, Math.min(SQUADS.length, n, Math.round(k) || 1))
  const order = [...rows].sort((a, b) => a.no - b.no)
  if (rand) for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  const base = Math.floor(n / k), extra = n % k, sq = new Map()
  let p = 0
  for (let q = 0; q < k; q++) for (let c = 0; c < base + (q < extra ? 1 : 0); c++) sq.set(order[p++], SQUADS[q])
  return rows.map((r) => ({ ...r, squad: sq.get(r) }))
}
