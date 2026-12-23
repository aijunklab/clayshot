import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MODES, modeLabel, STAGE, stageParams, createStageRun, evalDirections, EVAL_LEVEL } from '../src/modes.mjs'
import { LEVELS } from '../src/settings.mjs'

const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const count = (d) => d.reduce((o, k) => ({ ...o, [k]: (o[k] ?? 0) + 1 }), {})

test('모드 이름', () => {
  assert.deepEqual(Object.keys(MODES), ['zero', 'practice', 'stage', 'eval', 'team', 'duel'])
  assert.equal(modeLabel({ mode: 'practice', level: 'normal' }), '연습 보통')
  assert.equal(modeLabel({ mode: 'stage', level: 'easy' }), '스테이지')
})

test('평가 방향은 모두 같은 비율, 순서는 사람마다 다르다', () => {
  const d = evalDirections(10, mulberry(1))
  assert.deepEqual(count(d), { center: 4, left: 3, right: 3 })
  assert.notDeepEqual(d, evalDirections(10, mulberry(2)))
  assert.deepEqual(count(evalDirections(5, mulberry(3))), { center: 2, left: 2, right: 1 })
})

test('평가 난이도는 보통과 어려움 사이', () => {
  assert.ok(EVAL_LEVEL.speed > LEVELS.normal.speed && EVAL_LEVEL.speed < LEVELS.hard.speed)
  assert.ok(EVAL_LEVEL.hitBox < LEVELS.normal.hitBox && EVAL_LEVEL.hitBox > LEVELS.hard.hitBox)
})

test('스테이지: 5개 중 3개 맞히면 다음 단계, 1발째 명중은 보너스, 못 넘으면 끝', () => {
  const run = createStageRun()
  ;[true, true, true, false, false].forEach((h, i) => run.shot(h, i === 0))
  // 첫 발 20×1 + 두 번째 발 10×1 두 개 + 1단계 통과 보너스 50×1
  assert.deepEqual(run.state(), { stage: 2, score: 90, done: false })
  ;[false, false, false, true, true].forEach((h) => run.shot(h, false))
  // 2단계 두 번째 발 10×2 두 개, 통과 못 해 보너스 없음
  assert.deepEqual(run.state(), { stage: 2, score: 130, done: true })
})

test('스테이지는 최대 단계를 넘기면 끝', () => {
  const run = createStageRun()
  for (let i = 0; i < STAGE.max * STAGE.clays; i++) run.shot(true, true)
  assert.equal(run.state().done, true)
  assert.equal(run.state().stage, STAGE.max)
})

test('단계마다 눈에 띄게 어려워진다: 1단계는 연습 쉬움, 6단계부터 리드', () => {
  const e = LEVELS.easy
  assert.deepEqual([stageParams(1).speed, stageParams(1).patternScale, stageParams(1).hitBox, stageParams(1).lead], [e.speed, e.patternScale, e.hitBox, false])
  for (let n = 2; n <= 5; n++) assert.ok(stageParams(n).hitBox < stageParams(n - 1).hitBox && stageParams(n).speed > stageParams(n - 1).speed, `${n}단계`)
  const n = LEVELS.normal
  assert.deepEqual([stageParams(4).speed, stageParams(4).patternScale, stageParams(4).hitBox], [n.speed, n.patternScale, n.hitBox])
  assert.equal(stageParams(6).hitBox, 0)
  assert.equal(stageParams(5).lead, false); assert.equal(stageParams(6).lead, true)
  for (let n = 7; n <= 10; n++) assert.ok(stageParams(n).speed > stageParams(n - 1).speed && stageParams(n).patternScale < stageParams(n - 1).patternScale, `${n}단계`)
  assert.deepEqual(stageParams(99), stageParams(10))
  for (let n = 1; n <= 10; n++) assert.ok(stageParams(n).pace > 0 && stageParams(n).pace <= 1, `${n}단계 pace`)
})

test('8단계부터는 5개 중 4개를 맞혀야 통과, 진행 상황을 알려 준다', () => {
  const run = createStageRun()
  for (let i = 0; i < 7 * STAGE.clays; i++) run.shot(true, true)
  assert.equal(run.state().stage, 8)
  assert.deepEqual(run.progress(), { shot: 0, hits: 0, need: 4 })
  ;[true, true, true].forEach((h) => run.shot(h, true))
  assert.deepEqual(run.progress(), { shot: 3, hits: 3, need: 4 })
  ;[false, false].forEach((h) => run.shot(h, false))
  assert.equal(run.state().done, true)
  assert.equal(run.state().stage, 8)
})

test('10단계를 통과하면 그 단계 보너스까지 받고 끝', () => {
  const run = createStageRun()
  for (let i = 0; i < 10 * STAGE.clays; i++) run.shot(true, true)
  // 단계 s마다 첫 발 5개 20s×5 + 보너스 50s = 150s, s=1..10 합 55
  assert.deepEqual(run.state(), { stage: 10, score: 150 * 55, done: true })
})
