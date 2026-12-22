import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personRanking, classRanking, weekStart } from '../src/ranking.mjs'

const NOW = new Date(2026, 11, 23, 14, 0).getTime()   // 수요일
const st = (sid, cls, score, at = NOW) => ({ at, sid, grade: 2, cls, no: Number(sid.split('-')[2]), name: 'n' + sid, squad: 'A', mode: 'stage', level: 'stage', clays: 5, hits: 3, first: 1, score, group: null })
const recs = [st('2-3-1', 3, 12), st('2-3-1', 3, 20), st('2-1-4', 1, 20), st('2-1-5', 1, 9), { ...st('2-1-6', 1, 99), mode: 'practice' }, { ...st('3-1-1', 1, 50), grade: 3 }]

test('개인 순위는 스테이지 최고점, 동점은 같은 순위', () => {
  assert.deepEqual(personRanking(recs, { grade: 2 }).map((x) => [x.sid, x.best, x.rank]), [['2-1-4', 20, 1], ['2-3-1', 20, 1], ['2-1-5', 9, 3]])
})

test('반 순위는 학생 최고점의 평균', () => {
  assert.deepEqual(classRanking(recs, { grade: 2 }).map((x) => [x.cls, x.avg, x.rank]), [[3, 20, 1], [1, 14.5, 2]])
})

test('이번 주는 월요일 0시부터', () => {
  const ws = weekStart(NOW)
  assert.equal(new Date(ws).getDay(), 1)
  assert.equal(new Date(ws).getHours(), 0)
  assert.equal(personRanking([st('2-3-1', 3, 5, ws - 1)], { grade: 2, since: ws }).length, 0)
})
