// 수업 모드: 영점사격 / 연습(쉬움·보통·어려움) / 스테이지 / 평가
import { LEVELS } from './settings.mjs'

export const MODES = Object.freeze({ zero: '영점사격', practice: '연습', stage: '스테이지', eval: '평가' })
export const modeLabel = (s) => (s.mode === 'practice' ? `연습 ${LEVELS[s.level]?.label ?? ''}`.trim() : MODES[s.mode] ?? '')

// 평가: 모두 같은 조건. 보통보다 빠르고 판정이 빡빡하지만 리드는 요구하지 않는다
export const EVAL_LEVEL = Object.freeze({ speed: 30, patternScale: 1.1, lead: false, hitBox: 0.15 })

export const STAGE = Object.freeze({ clays: 5, pass: 3, max: 10 })

export function stageParams(n) {
  const k = Math.max(0, n - 1), e = LEVELS.easy
  return {
    speed: Math.min(35, e.speed + 1.2 * k),
    patternScale: Math.max(0.9, e.patternScale * 0.93 ** k),
    hitBox: Math.max(0, e.hitBox - 0.12 * k),
    lead: n >= 6,
  }
}

// 명중 1점, 1발째에 맞히면 1점 더. 한 단계 5개 중 3개를 맞혀야 다음 단계
export function createStageRun() {
  let stage = 1, score = 0, inStage = 0, hitsInStage = 0, done = false
  return {
    shot(hit, first) {
      if (done) return this.state()
      inStage++
      if (hit) { hitsInStage++; score += first ? 2 : 1 }
      if (inStage === STAGE.clays) {
        if (hitsInStage < STAGE.pass || stage === STAGE.max) done = true
        else { stage++; inStage = 0; hitsInStage = 0 }
      }
      return this.state()
    },
    state: () => ({ stage, score, done }),
  }
}

// 방향 비율은 모두 같게(정면 4할, 나머지 좌우 반씩), 순서만 섞는다: 앞사람 순서를 외워도 소용없게
export function evalDirections(n, rand) {
  const center = Math.round(n * 0.4), left = Math.ceil((n - center) / 2), right = n - center - left
  const d = [...Array(center).fill('center'), ...Array(left).fill('left'), ...Array(right).fill('right')]
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]] }
  return d
}
