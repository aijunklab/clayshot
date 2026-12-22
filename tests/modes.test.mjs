import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MODES, modeLabel, STAGE, stageParams, createStageRun, evalDirections, EVAL_LEVEL } from '../src/modes.mjs'
import { LEVELS } from '../src/settings.mjs'

const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const count = (d) => d.reduce((o, k) => ({ ...o, [k]: (o[k] ?? 0) + 1 }), {})

test('모드 이름', () => {
  assert.deepEqual(Object.keys(MODES), ['zero', 'practice', 'stage', 'eval'])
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
  assert.deepEqual(run.state(), { stage: 2, score: 4, done: false })
  ;[false, false, false, true, true].forEach((h) => run.shot(h, false))
  assert.deepEqual(run.state(), { stage: 2, score: 6, done: true })
})

test('스테이지는 최대 단계를 넘기면 끝', () => {
  const run = createStageRun()
  for (let i = 0; i < STAGE.max * STAGE.clays; i++) run.shot(true, true)
  assert.equal(run.state().done, true)
  assert.equal(run.state().stage, STAGE.max)
})

test('단계가 오를수록 어려워진다', () => {
  assert.ok(stageParams(5).speed > stageParams(1).speed)
  assert.ok(stageParams(5).hitBox < stageParams(1).hitBox)
  assert.equal(stageParams(5).lead, false)
  assert.equal(stageParams(6).lead, true)
  assert.ok(stageParams(99).speed <= 35 && stageParams(99).patternScale >= 0.9 && stageParams(99).hitBox >= 0)
})
