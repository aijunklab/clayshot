// 수업 모드: 영점사격 / 연습(쉬움·보통·어려움) / 스테이지 / 평가
import { LEVELS } from './settings.mjs'

export const MODES = Object.freeze({ zero: '영점사격', practice: '연습', stage: '스테이지', eval: '평가' })
export const modeLabel = (s) => (s.mode === 'practice' ? `연습 ${LEVELS[s.level]?.label ?? ''}`.trim() : MODES[s.mode] ?? '')

// 평가: 모두 같은 조건. 보통보다 빠르고 판정이 빡빡하지만 리드는 요구하지 않는다
export const EVAL_LEVEL = Object.freeze({ speed: 30, patternScale: 1.1, lead: false, hitBox: 0.15 })

export const STAGE = Object.freeze({ clays: 5, pass: 3, max: 10 })

// 단계표: 단계마다 체감이 오도록 크게 뛴다. 1단계 = 연습 쉬움, 5단계에 판정이 실제 크기, 6단계부터 리드(앞을 쏴야 맞음), 8단계부터 4개 통과
// speed m/s, patternScale = 산탄 퍼짐, hitBox = 크게 그린 클레이 중 명중으로 쳐 주는 비율
const STAGES = [
  { speed: LEVELS.easy.speed, patternScale: LEVELS.easy.patternScale, hitBox: LEVELS.easy.hitBox, lead: false, pass: 3 },
  { speed: 25, patternScale: 1.5, hitBox: 0.6, lead: false, pass: 3 },
  { speed: 28, patternScale: 1.25, hitBox: 0.3, lead: false, pass: 3 },
  { speed: 30, patternScale: 1.1, hitBox: 0.15, lead: false, pass: 3 },
  { speed: 32, patternScale: 1, hitBox: 0, lead: false, pass: 3 },
  { speed: 30, patternScale: 1.2, hitBox: 0, lead: true, pass: 3 },   // 리드가 처음 나오는 단계: 속도는 살짝 늦춘다
  { speed: 32, patternScale: 1.1, hitBox: 0, lead: true, pass: 3 },
  { speed: 34, patternScale: 1, hitBox: 0, lead: true, pass: 4 },
  { speed: 36, patternScale: 0.95, hitBox: 0, lead: true, pass: 4 },
  { speed: 38, patternScale: 0.9, hitBox: 0, lead: true, pass: 4 },
]
const stageRow = (n) => STAGES[Math.min(STAGES.length, Math.max(1, n)) - 1]
export const stagePass = (n) => stageRow(n).pass

export function stageParams(n) {
  const { pass, ...p } = stageRow(n)
  return p
}

// 명중 1점, 1발째에 맞히면 1점 더. 한 단계 5개 중 통과 개수(stagePass)를 맞혀야 다음 단계
export function createStageRun() {
  let stage = 1, score = 0, inStage = 0, hitsInStage = 0, done = false
  return {
    shot(hit, first) {
      if (done) return this.state()
      inStage++
      if (hit) { hitsInStage++; score += first ? 2 : 1 }
      if (inStage === STAGE.clays) {
        if (hitsInStage < stagePass(stage) || stage === STAGE.max) done = true
        else { stage++; inStage = 0; hitsInStage = 0 }
      }
      return this.state()
    },
    state: () => ({ stage, score, done }),
    progress: () => ({ shot: inStage, hits: hitsInStage, need: stagePass(stage) }),
  }
}


// 방향 비율은 모두 같게(정면 4할, 나머지 좌우 반씩), 순서만 섞는다: 앞사람 순서를 외워도 소용없게
export function evalDirections(n, rand) {
  const center = Math.round(n * 0.4), left = Math.ceil((n - center) / 2), right = n - center - left
  const d = [...Array(center).fill('center'), ...Array(left).fill('left'), ...Array(right).fill('right')]
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]] }
  return d
}
