// 경기 기록: 1인 1경기 한 줄. 큰 화면 PC localStorage에만 있으므로 CSV·백업 파일로 내보낸다
import { sanitizeRoster } from './roster.mjs'

const MAX = 20000
const MODE_KO = { zero: '영점사격', practice: '연습', stage: '스테이지', eval: '평가' }
const LEVEL_KO = { intro: '입문', easy: '쉬움', normal: '보통', hard: '어려움', eval: '평가', stage: '스테이지', zero: '-' }
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi

function valid(x) {
  return x && typeof x === 'object' && Number.isFinite(x.at) && x.at > 0 && typeof x.sid === 'string' && x.sid.length <= 12 &&
    int(x.grade, 1, 6) && int(x.cls, 1, 30) && int(x.no, 1, 99) && typeof x.name === 'string' && x.name.length <= 20 &&
    typeof x.squad === 'string' && x.squad.length <= 1 && Object.hasOwn(MODE_KO, x.mode) && typeof x.level === 'string' && x.level.length <= 10 &&
    int(x.clays, 0, 999) && int(x.hits, 0, 999) && int(x.first, 0, 999) && int(x.score, 0, 9999) && (x.group === null || (Number.isFinite(x.group) && x.group >= 0)) &&
    (x.rh == null || (Array.isArray(x.rh) && x.rh.length <= 4 && x.rh.every((h) => int(h, 0, 999)))) && (x.pose == null || int(x.pose, 0, 100))
}
const pick = ({ at, sid, grade, cls, no, name, squad, mode, level, clays, hits, first, score, group, rh, pose }) => ({ at, sid, grade, cls, no, name, squad, mode, level, clays, hits, first, score, group, rh: rh ? [...rh] : null, pose: pose ?? null })   // rh: 평가 라운드별 명중, pose: 코치 체크 잘함 %

export const sanitizeRecords = (raw) => (Array.isArray(raw) ? raw.filter(valid).map(pick) : [])

export const addRecords = (list, recs) => [...list, ...sanitizeRecords(recs)].slice(-MAX)
// 다른 컴퓨터의 백업을 합친다: 같은 순간·같은 학생·같은 모드는 한 번만
export function mergeRecords(list, recs) {
  const seen = new Set(), key = (x) => `${x.at}|${x.sid}|${x.mode}`
  return [...sanitizeRecords(list), ...sanitizeRecords(recs)].filter((x) => !seen.has(key(x)) && seen.add(key(x))).sort((a, b) => a.at - b.at).slice(-MAX)
}

const pad = (n) => String(n).padStart(2, '0')
const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
// 엑셀은 =,+,-,@로 시작하면 수식으로 읽는다
const cell = (v) => {
  let s = String(v ?? '')
  if (/^[=+\-@]/.test(s)) s = "'" + s
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const HEAD = '날짜,학년,반,번호,이름,조,모드,난이도,클레이,명중,1발째명중,점수,탄착군cm,자세·절차%'

export function toCsv(list, which) {
  const rows = sanitizeRecords(list).filter((x) => (which === 'eval') === (x.mode === 'eval'))
    .map((x) => [stamp(x.at), x.grade, x.cls, x.no, x.name, x.squad, MODE_KO[x.mode], LEVEL_KO[x.level] ?? x.level, x.clays, x.hits, x.first, x.score, x.group ?? '', x.pose ?? '',
      ...(which === 'eval' ? [0, 1, 2, 3].map((i) => x.rh?.[i] ?? '') : [])].map(cell).join(','))
  return '\uFEFF' + [which === 'eval' ? HEAD + ',1라운드,2라운드,3라운드,4라운드' : HEAD, ...rows].join('\n') + '\n'
}

export const toBackup = ({ roster, records, settings }) => JSON.stringify({ app: 'clayshot', v: 1, at: Date.now(), roster, records, settings })

export function fromBackup(text) {
  let o
  try { o = JSON.parse(text) } catch { return null }
  if (!o || o.app !== 'clayshot' || o.v !== 1) return null
  return { roster: sanitizeRoster(o.roster), records: sanitizeRecords(o.records), settings: o.settings && typeof o.settings === 'object' ? o.settings : {} }
}
