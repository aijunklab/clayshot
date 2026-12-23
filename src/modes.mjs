// 수업 모드: 영점사격 / 연습(입문·쉬움·보통·어려움) / 스테이지 / 평가
import { LEVELS } from './settings.mjs'

export const MODES = Object.freeze({ zero: '영점사격', practice: '연습', stage: '스테이지', eval: '평가', team: '조별 대결', duel: '1대1' })
export const modeLabel = (s) => (s.mode === 'practice' ? `연습 ${LEVELS[s.level]?.label ?? ''}`.trim() : MODES[s.mode] ?? '')

// 평가: 모두 같은 조건. 보통보다 빠르고 판정이 빡빡하지만 리드는 요구하지 않는다
export const EVAL_LEVEL = Object.freeze({ speed: 28, patternScale: 1.4, lead: false, hitBox: 0.4, pace: 0.92 })

export const STAGE = Object.freeze({ clays: 5, pass: 3, max: 10 })

// 단계표: 1단계 = 연습 쉬움, 4단계 = 연습 보통, 6단계부터 판정이 실제 크기 + 리드(앞을 쏴야 맞음), 8단계부터 4개 통과
// 12-22 교사 시험: 3단계가 살짝 어렵다 → 2~5단계를 완만하게
// speed m/s, patternScale = 산탄 퍼짐, hitBox = 크게 그린 클레이 중 명중으로 쳐 주는 비율
const STAGES = [
  { speed: LEVELS.easy.speed, patternScale: LEVELS.easy.patternScale, hitBox: LEVELS.easy.hitBox, pace: LEVELS.easy.pace, lead: false, pass: 3 },
  { speed: 23, patternScale: 1.9, hitBox: 1, pace: 0.75, lead: false, pass: 3 },
  { speed: 25, patternScale: 1.75, hitBox: 0.85, pace: 0.8, lead: false, pass: 3 },
  { speed: LEVELS.normal.speed, patternScale: LEVELS.normal.patternScale, hitBox: LEVELS.normal.hitBox, pace: LEVELS.normal.pace, lead: false, pass: 3 },
  { speed: 28, patternScale: 1.4, hitBox: 0.4, pace: 0.92, lead: false, pass: 3 },
  // 6단계부터 바람(옆으로 미는 가속도 m/s², 클레이마다 방향이 바뀐다): 깃발을 읽는 과제
  { speed: 30, patternScale: 1.2, hitBox: 0, lead: true, pass: 3, wind: 0.5 },   // 리드가 처음 나오는 단계: 속도는 살짝 늦춘다
  { speed: 32, patternScale: 1.1, hitBox: 0, lead: true, pass: 3, wind: 0.9 },
  { speed: 34, patternScale: 1, hitBox: 0, lead: true, pass: 4, wind: 1.3 },
  { speed: 36, patternScale: 0.95, hitBox: 0, lead: true, pass: 4, wind: 1.7 },
  { speed: 38, patternScale: 0.9, hitBox: 0, lead: true, pass: 4, wind: 2 },
]
const stageRow = (n) => STAGES[Math.min(STAGES.length, Math.max(1, n)) - 1]
export const stagePass = (n) => stageRow(n).pass

export function stageParams(n) {
  const { pass, ...p } = stageRow(n)
  return { pace: 1, ...p }   // 빠뜨리면 앞 단계의 느린 시간이 그대로 남는다
}

// 점수는 단계가 오를수록 크게 쌓인다: 첫 발 명중 20×단계, 두 번째 발 10×단계, 단계 통과 보너스 50×단계
export const stagePoints = (stage, first) => (first ? 20 : 10) * stage
export const stageBonus = (stage) => 50 * stage
// 한 단계 5개 중 통과 개수(stagePass)를 맞혀야 다음 단계
export function createStageRun() {
  let stage = 1, score = 0, inStage = 0, hitsInStage = 0, done = false
  return {
    shot(hit, first) {
      if (done) return this.state()
      inStage++
      if (hit) { hitsInStage++; score += stagePoints(stage, first) }
      if (inStage === STAGE.clays) {
        if (hitsInStage < stagePass(stage)) done = true
        else { score += stageBonus(stage); if (stage === STAGE.max) done = true; else { stage++; inStage = 0; hitsInStage = 0 } }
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
