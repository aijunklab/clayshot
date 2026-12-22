// 큰 화면 설정. localStorage와 입력칸에서 오는 값이라 범위를 벗어나면 기본값·경계값으로 돌린다
// 처음 배우는 학생 기준 연습 기본값 (시험판 1차 피드백: 너무 어렵다)
export const DEFAULT_SETTINGS = Object.freeze({ widthM: 1.4, distanceM: 3.5, patternScale: 1.5, speed: 25, lead: false, pullDelay: 1.15, holdCheck: true, zeroOnly: false })
const RANGES = { widthM: [0.5, 10], distanceM: [1, 20], patternScale: [0.5, 2], speed: [20, 35], pullDelay: [0, 3] }

export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS }
  if (!raw || typeof raw !== 'object') return s
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const v = raw[k]
    if (typeof v === 'number' && Number.isFinite(v) && (v > 0 || (k === 'pullDelay' && v === 0))) s[k] = Math.min(hi, Math.max(lo, v))
  }
  if (typeof raw.lead === 'boolean') s.lead = raw.lead
  if (typeof raw.holdCheck === 'boolean') s.holdCheck = raw.holdCheck
  if (typeof raw.zeroOnly === 'boolean') s.zeroOnly = raw.zeroOnly
  return s
}

export function parseSettings(text) {
  try { return sanitizeSettings(JSON.parse(text || '{}')) } catch { return { ...DEFAULT_SETTINGS } }
}
