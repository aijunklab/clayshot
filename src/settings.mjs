// 큰 화면 설정. localStorage와 입력칸에서 오는 값이라 범위를 벗어나면 기본값·경계값으로 돌린다
// 연습 난이도: 선생님은 숫자 대신 이 넷 중에서 고른다. hitBox = 크게 그린 클레이 중 명중으로 쳐 주는 비율(0이면 실제 크기)
export const LEVELS = Object.freeze({
  // 12-23 학생 3명 시험: 보통(0.3)은 화면에서 반지름 2cm라 많이 어려워했다 → 입문을 새로 두고 쉬움·보통을 넓혔다
  // pace = 클레이 시간의 빠르기. 던지는 속도만 낮추면 금방 땅에 떨어져서, 같은 길을 천천히 날게 한다
  intro: { label: '입문', speed: 22, patternScale: 2.6, lead: false, hitBox: 1.6, pace: 0.55 },
  easy: { label: '쉬움', speed: 22, patternScale: 2.1, lead: false, hitBox: 1.2, pace: 0.7 },
  normal: { label: '보통', speed: 26, patternScale: 1.6, lead: false, hitBox: 0.7, pace: 0.85 },
  hard: { label: '어려움', speed: 32, patternScale: 1, lead: true, hitBox: 0, pace: 1 },
})
const levelValues = (k) => { const { label, ...v } = LEVELS[k]; return v }
export const withLevel = (s, level) => ({ ...s, level, ...levelValues(level) })

// 기다리는 학생(다음 차례)이 지금 쏘는 친구를 보며 누르는 체크 항목. 교사가 수업 설정에서 고친다
export const COACH_ITEMS = Object.freeze(['견착하고 멈췄나요', '풀 뒤 서두르지 않고 따라갔나요', '총구를 앞쪽으로 유지했나요'])
export const DEFAULT_SETTINGS = Object.freeze(withLevel({ widthM: 1.4, distanceM: 3.5, pullDelay: 1.15, holdCheck: true, mode: 'practice', shots: 10, evalRounds: 1, evalClays: 10, teamClays: 5, duelClays: 5, coachItems: COACH_ITEMS, weather: '맑음', lastClass: null }, 'intro'))
export const PRACTICE_LEVELS = Object.freeze(Object.keys(LEVELS))
const MODE_KEYS = ['zero', 'practice', 'stage', 'eval', 'team', 'duel']
const SHOTS = [5, 10, 15, 25]
const RANGES = { widthM: [0.5, 10], distanceM: [1, 20], patternScale: [0.5, 2], speed: [20, 35], pullDelay: [0, 3] }

export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS }
  if (!raw || typeof raw !== 'object') return s
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const v = raw[k]
    if (typeof v === 'number' && Number.isFinite(v) && (v > 0 || (k === 'pullDelay' && v === 0))) s[k] = Math.min(hi, Math.max(lo, v))
  }
  if (typeof raw.lead === 'boolean') s.lead = raw.lead
  if (typeof raw.hitBox === 'number' && raw.hitBox >= 0 && raw.hitBox <= 1) s.hitBox = raw.hitBox
  if (Object.hasOwn(LEVELS, raw.level)) s.level = raw.level
  if (typeof raw.holdCheck === 'boolean') s.holdCheck = raw.holdCheck
  if (MODE_KEYS.includes(raw.mode)) s.mode = raw.mode
  if (SHOTS.includes(raw.shots)) s.shots = raw.shots
  if (SHOTS.includes(raw.evalClays)) s.evalClays = raw.evalClays
  if ([3, 5, 10].includes(raw.teamClays)) s.teamClays = raw.teamClays
  if ([5, 10].includes(raw.duelClays)) s.duelClays = raw.duelClays
  if (['맑음', '해질녘', '비', '눈', '야간', '랜덤'].includes(raw.weather)) s.weather = raw.weather
  if ([1, 2, 3, 4].includes(raw.evalRounds)) s.evalRounds = raw.evalRounds
  if (Array.isArray(raw.coachItems)) s.coachItems = raw.coachItems.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 24)).slice(0, 3)
  const lc = raw.lastClass
  if (lc && Number.isInteger(lc.grade) && Number.isInteger(lc.cls) && lc.grade >= 1 && lc.grade <= 6 && lc.cls >= 1 && lc.cls <= 30) s.lastClass = { grade: lc.grade, cls: lc.cls }
  return s
}

export function parseSettings(text) {
  try { return sanitizeSettings(JSON.parse(text || '{}')) } catch { return { ...DEFAULT_SETTINGS } }
}
