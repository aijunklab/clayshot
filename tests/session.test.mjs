import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/session.mjs'

const stu = (no, squad) => ({ id: `2-3-${no}`, grade: 2, cls: 3, no, name: `학생${no}`, squad })
const students = [1, 2, 3, 4, 5].map((n) => stu(n, 'A')).concat([stu(6, 'B')])
const fifteen = Array.from({ length: 15 }, (_, i) => stu(i + 1, 'ABC'[Math.floor(i / 5)]))

test('먼저 고른 쪽만, 같은 폰은 다시 골라도 된다', () => {
  const s = createSession({ students })
  assert.equal(s.pick('p1', '2-3-1').ok, true)
  assert.deepEqual(s.pick('p2', '2-3-1'), { ok: false, why: 'taken' })
  assert.equal(s.pick('p1', '2-3-2').ok, true)
  assert.equal(s.peerOf('2-3-1'), null)
  assert.equal(s.peerOf('2-3-2'), 'p1')
})

test('다른 반 학생은 거절', () => assert.deepEqual(createSession({ students }).pick('p1', '2-4-1'), { ok: false, why: 'unknown' }))

test('고른 직후는 영점 중, 영점 중이 있으면 시작 불가, 빈 사대는 무관', () => {
  const s = createSession({ students })
  assert.equal(s.canStart(), false)
  s.pick('p1', '2-3-1'); s.pick('p2', '2-3-2')
  assert.deepEqual(s.pads().map((p) => p.status), ['zeroing', 'zeroing', 'empty', 'empty', 'empty'])
  s.setZeroing('2-3-1', false); assert.equal(s.canStart(), false)
  s.setZeroing('2-3-2', false); assert.equal(s.canStart(), true)
  assert.deepEqual(s.turnOrder(), ['2-3-1', '2-3-2'])
})

test('대기 조 학생은 사대에 없고, 인원은 반 전체로 센다', () => {
  const s = createSession({ students })
  s.pick('p6', '2-3-6')
  assert.equal(s.pads().some((p) => p.sid === '2-3-6'), false)
  assert.deepEqual([s.joinedCount(), s.total()], [1, 6])
  assert.equal(s.isCurrent('2-3-6'), false)
})

test('조 넘기기는 A→B→C→A, 넘어온 조는 영점부터', () => {
  const s = createSession({ students: fifteen })
  s.pick('p6', '2-3-6'); s.setZeroing('2-3-6', false)
  assert.equal(s.current(), 'A'); assert.equal(s.nextLabel(), 'B')
  assert.equal(s.next(), 'B')
  assert.equal(s.pads()[0].status, 'zeroing')
  s.next()
  assert.equal(s.next(), 'A')
})

test('다 쏜 학생은 done, 교사가 빼면 빈 사대', () => {
  const s = createSession({ students })
  s.pick('p1', '2-3-1'); s.setZeroing('2-3-1', false); s.setDone('2-3-1')
  assert.equal(s.pads()[0].status, 'done')
  assert.deepEqual(s.turnOrder(), [])
  s.unpick('2-3-1')
  assert.equal(s.pads()[0].status, 'empty')
  assert.equal(s.studentOf('p1'), null)
})

test('재접속해도 고른 이름 유지', () => {
  const s = createSession({ students })
  s.pick('p1', '2-3-1')
  s.rejoin('p1')
  assert.equal(s.studentOf('p1').id, '2-3-1')
})

test('조원이 사대보다 많으면 사대 번호를 이어서 준다', () => {
  const six = [1, 2, 3, 4, 5, 6].map((n) => stu(n, 'A'))
  assert.deepEqual(createSession({ students: six, stations: 5 }).pads().map((p) => p.pad), [1, 2, 3, 4, 5, 6])
})

test('again: 다 쏜 학생을 같은 조로 다시 쏘게 준비 상태로', () => {
  const s = createSession({ students: [{ id: 'a', no: 1, name: '가', squad: 'A' }, { id: 'b', no: 2, name: '나', squad: 'A' }] })
  s.pick('p1', 'a'); s.setZeroing('a', false); s.setDone('a')
  s.again()
  assert.equal(s.statusOf('a'), 'ready')
  assert.equal(s.statusOf('b'), null)
  assert.equal(s.canStart(), true)
})

test('폰 바꾸기: 새 폰이 같은 학생을 이어받고 상태는 그대로', () => {
  const s = createSession({ students: [{ id: 'a', name: '가', squad: 'A' }, { id: 'b', name: '나', squad: 'A' }] })
  s.pick('p1', 'a'); s.setZeroing('a', false)
  assert.equal(s.pick('p2', 'a').why, 'taken')
  s.transfer('a', 'p2')
  assert.equal(s.peerOf('a'), 'p2')
  assert.equal(s.studentOf('p1'), null)
  assert.equal(s.statusOf('a'), 'ready')
})

test('1대1 선수 고르기: 조와 상관없이 고른 둘만 사대에', () => {
  const s = createSession({ students: [{ id: 'a', no: 1, name: '가', squad: 'A' }, { id: 'b', no: 2, name: '나', squad: 'A' }, { id: 'c', no: 3, name: '다', squad: 'B' }] })
  s.setLineup([])
  s.pick('p1', 'a'); s.pick('p3', 'c')
  assert.equal(s.isCurrent('a'), false)
  assert.deepEqual(s.pads(), [])
  s.setLineup(['c', 'a'])
  assert.equal(s.isCurrent('c'), true)
  assert.deepEqual(s.pads().map((p) => [p.pad, p.sid, p.status]), [[1, 'c', 'zeroing'], [2, 'a', 'zeroing']])
  s.setZeroing('c', false); s.setZeroing('a', false)
  assert.deepEqual(s.turnOrder(), ['c', 'a'])
  s.setLineup(null)   // 조 모드로 돌아감
  assert.equal(s.isCurrent('a'), true)
})

test('선수를 한 명 바꿔도 남은 선수의 영점은 그대로', () => {
  const s = createSession({ students: [{ id: 'a', no: 1, name: '가', squad: 'A' }, { id: 'b', no: 2, name: '나', squad: 'A' }, { id: 'c', no: 3, name: '다', squad: 'A' }] })
  s.setLineup(['a', 'b']); s.pick('p1', 'a'); s.pick('p2', 'b'); s.pick('p3', 'c'); s.setZeroing('a', false)
  s.setLineup(['a', 'c'])
  assert.equal(s.statusOf('a'), 'ready')
  assert.equal(s.statusOf('c'), 'zeroing')
  assert.equal(s.statusOf('b'), null)
})
