import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeRecords, addRecords, toCsv, toBackup, fromBackup, mergeRecords } from '../src/records.mjs'

const r = (o) => ({ at: new Date(2026, 11, 22, 10, 5).getTime(), sid: '2-3-1', grade: 2, cls: 3, no: 1, name: '김서준', squad: 'A', mode: 'practice', level: 'normal', clays: 10, hits: 7, first: 5, score: 7, group: null, ...o })

test('CSV는 BOM과 머리말, 평가는 따로', () => {
  const list = [r(), r({ mode: 'eval', level: 'eval', hits: 9 })]
  const ev = toCsv(list, 'eval'), other = toCsv(list, 'other')
  assert.ok(ev.startsWith('\uFEFF날짜,학년,반,번호,이름,조,모드,난이도,클레이,명중,1발째명중,점수,탄착군cm'))
  assert.equal(ev.trim().split('\n').length, 2)
  assert.match(ev, /,평가,/)
  assert.match(other, /^2026-12-22 10:05,2,3,1,김서준,A,연습,보통,10,7,5,7,,$/m)
})

test('이름의 쉼표와 따옴표를 이스케이프', () => assert.match(toCsv([r({ name: '김"서,준' })], 'other'), /"김""서,준"/))

test('엑셀 수식으로 읽히는 이름은 무력화', () => assert.match(toCsv([r({ name: '=1+1' })], 'other'), /,'=1\+1,/))

test('백업 왕복, 깨진 파일은 null', () => {
  const b = toBackup({ roster: [], records: [r()], settings: {} })
  assert.equal(fromBackup(b).records.length, 1)
  assert.equal(fromBackup('{'), null)
  assert.equal(fromBackup('{"app":"x"}'), null)
})

test('깨진 기록 항목은 버린다', () => assert.equal(sanitizeRecords([r(), { mode: 'x' }, 3]).length, 1))

test('기록은 최대 개수를 넘으면 오래된 것부터 버린다', () => {
  const many = Array.from({ length: 20000 }, (_, i) => r({ at: i + 1 }))
  const out = addRecords(many, [r({ at: 99999999 })])
  assert.equal(out.length, 20000)
  assert.equal(out[0].at, 2)
})

test('평가 CSV는 라운드별 명중을 칸으로', () => {
  const csv = toCsv([r({ mode: 'eval', level: 'eval', clays: 20, hits: 13, rh: [6, 7] })], 'eval')
  assert.match(csv.split('\n')[0], /,1라운드,2라운드,3라운드,4라운드$/)
  assert.match(csv.split('\n')[1], /,6,7,,$/)
  assert.deepEqual(sanitizeRecords([r({ rh: [6, 7] })])[0].rh, [6, 7])
  assert.equal(sanitizeRecords([r({ rh: [1, 2, 3, 4, 5] })]).length, 0)
  assert.equal(sanitizeRecords([r()])[0].rh, null)
  assert.doesNotMatch(toCsv([r()], 'other').split('\n')[0], /라운드/)
})

test('자세·절차 %(코치 체크)는 있어도 없어도 되고 CSV에 칸이 있다', () => {
  assert.equal(sanitizeRecords([r({ pose: 80 })])[0].pose, 80)
  assert.equal(sanitizeRecords([r()])[0].pose, null)
  assert.equal(sanitizeRecords([r({ pose: 101 })]).length, 0)
  const csv = toCsv([r({ pose: 75 })], 'other').split('\n')
  assert.match(csv[0], /,탄착군cm,자세·절차%$/)
  assert.match(csv[1], /,7,,75$/)
})

test('백업 합치기: 같은 기록은 한 번만, 시간순', () => {
  const a = r({ at: 1000 }), b = r({ at: 2000 }), c = r({ at: 1500, sid: '2-3-2', no: 2, name: '이하은' })
  const m = mergeRecords([a, b], [b, c])
  assert.deepEqual(m.map((x) => x.at), [1000, 1500, 2000])
})
