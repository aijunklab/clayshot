import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseClassLines, autoSquads, parseRoster, sanitizeRoster, classesOf, studentsOf, squadsOf } from '../src/roster.mjs'

test('붙여넣은 명단을 학생으로 바꾸고 조가 없으면 5명씩 나눈다', () => {
  const text = '학년\t반\t번호\t이름\n2\t3\t1\t김서준\n' + [2, 3, 4, 5, 6, 7].map((n) => `2\t3\t${n}\t학생${n}`).join('\n')
  const { students, errors } = parseRoster(text)
  assert.equal(errors.length, 0)
  assert.equal(students.length, 7)
  assert.deepEqual(students[0], { id: '2-3-1', grade: 2, cls: 3, no: 1, name: '김서준', squad: 'A' })
  assert.equal(students[5].squad, 'B')
})

test('잘못된 줄은 알려 주고 나머지는 쓴다', () => {
  const { students, errors } = parseRoster('2,3,1,김서준\n2,x,2,이하은\n2,3,3,박지호,C')
  assert.equal(students.length, 2)
  assert.equal(students[1].squad, 'C')
  assert.match(errors[0], /^2번째 줄/)
})

test('깨진 저장값은 빈 명단', () => {
  assert.deepEqual(sanitizeRoster('x'), [])
  assert.deepEqual(sanitizeRoster([{ id: 1 }]), [])
})

test('저장값의 중복 학생은 뒤의 것을 버린다', () => {
  const a = { id: '2-3-1', grade: 2, cls: 3, no: 1, name: '가', squad: 'A' }
  assert.equal(sanitizeRoster([a, { ...a, name: '나' }]).length, 1)
})

test('학년별 반 목록, 반 학생, 조', () => {
  const { students } = parseRoster('2 3 2 가\n2 1 1 나\n1 5 1 다\n2 3 1 라 B')
  assert.deepEqual(classesOf(students), [{ grade: 1, classes: [5] }, { grade: 2, classes: [1, 3] }])
  assert.deepEqual(studentsOf(students, 2, 3).map((s) => s.name), ['라', '가'])
  assert.deepEqual(squadsOf(studentsOf(students, 2, 3)), ['A', 'B'])
})

test('한 반 명단 칸에 붙여 넣은 줄을 번호·이름·조로 읽는다', () => {
  const r = parseClassLines('번호\t이름\n1\t김서준\tB\n2 이하은\n최민수\n\n2\t3\t7\t박지호')
  assert.deepEqual(r, [
    { no: 1, name: '김서준', squad: 'B' },
    { no: 2, name: '이하은', squad: '' },
    { no: 3, name: '최민수', squad: '' },
    { no: 7, name: '박지호', squad: '' },
  ])
})

test('조는 번호순으로 5명씩 다시 나눈다', () => {
  const rows = [6, 1, 2, 3, 4, 5].map((no) => ({ no, name: 'x' + no, squad: 'C' }))
  assert.deepEqual(autoSquads(rows).map((r) => `${r.no}${r.squad}`), ['6B', '1A', '2A', '3A', '4A', '5A'])
})
