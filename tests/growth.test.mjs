import { test } from 'node:test'
import assert from 'node:assert/strict'
import { growthOf, prevDayRate, chartSvg, comboOf } from '../src/growth.mjs'

const at = (m, d, h = 10) => new Date(2026, m - 1, d, h).getTime()
const r = (o) => ({ sid: '3-4-1', mode: 'practice', level: 'normal', clays: 10, hits: 5, first: 3, score: 5, group: null, ...o })

test('하루 연습·평가를 합친 명중률, 그날 가장 많이 쏜 난이도', () => {
  const recs = [r({ at: at(12, 1), hits: 3, level: 'easy' }), r({ at: at(12, 1, 11), hits: 7, clays: 10, mode: 'eval', level: 'eval' }),
    r({ at: at(12, 2), clays: 5, hits: 5, level: 'hard' }), r({ at: at(12, 3), mode: 'stage', level: 'stage', score: 12 }), r({ at: at(12, 3), sid: 'x' })]
  const g = growthOf(recs, '3-4-1')
  assert.deepEqual(g.days.map((x) => [x.d, x.r]), [['12.1', 50], ['12.2', 100]])
  assert.equal(g.days[1].l, '어려움')
  assert.deepEqual(g.best, { r: 100, d: '12.2' })
  assert.deepEqual(g.stage, { s: 12, d: '12.3' })
  assert.deepEqual(g.evalLast, { hits: 7, clays: 10, d: '12.1' })
})

test('그래프는 최근 20일까지, 기록 없으면 빈 값', () => {
  const recs = Array.from({ length: 25 }, (_, i) => r({ at: at(11, i + 1) }))
  assert.equal(growthOf(recs, '3-4-1').days.length, 20)
  assert.equal(growthOf(recs, '3-4-1').days[0].d, '11.6')
  const e = growthOf([], 'a')
  assert.deepEqual([e.days, e.best, e.stage, e.evalLast], [[], null, null, null])
})

test('지난번 = 같은 모드의 바로 전 날짜(오늘 기록은 빼고)', () => {
  const recs = [r({ at: at(12, 1), hits: 2 }), r({ at: at(12, 4), hits: 4 }), r({ at: at(12, 4, 11), hits: 6 }), r({ at: at(12, 8), hits: 9 }), r({ at: at(12, 6), hits: 1, mode: 'eval' })]
  assert.equal(prevDayRate(recs, '3-4-1', 'practice', at(12, 8, 12)), 50)
  assert.equal(prevDayRate(recs, '3-4-1', 'practice', at(12, 1, 12)), null)
})

test('chartSvg는 점 하나여도 그린다', () => {
  assert.equal(chartSvg([]), '')
  const s = chartSvg([{ d: '12.1', r: 40, l: '보통' }])
  assert.match(s, /<svg/); assert.doesNotMatch(s, /NaN/)
})

test('연속 명중은 마지막으로 놓친 뒤부터 센다', () => {
  assert.deepEqual([[], [false], [true], [true, false, true, true], [true, true, true]].map(comboOf), [0, 0, 1, 2, 3])
})
