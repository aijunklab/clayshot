import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseClassLines, autoSquads, balancedSquads, skillsFromRecords, parseRoster, sanitizeRoster, classesOf, studentsOf, squadsOf } from '../src/roster.mjs'

test('붙여넣은 명단을 학생으로 바꾸고 조가 없으면 5명씩 나눈다', () => {
  const text = '학년\t반\t번호\t이름\n2\t3\t1\t김서준\n' + [2, 3, 4, 5, 6, 7].map((n) => `2\t3\t${n}\t학생${n}`).join('\n')
  const { students, errors } = parseRoster(text)
  assert.equal(errors.length, 0)
  assert.equal(students.length, 7)
  assert.deepEqual(students[0], { id: '2-3-1', grade: 2, cls: 3, no: 1, name: '김서준', squad: 'A', skill: null })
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

test('조 개수를 정하면 번호순으로 고르게 나눈다 (앞 조가 1명 더)', () => {
  const rows = [6, 1, 2, 3, 4, 5, 7].map((no) => ({ no, name: 'x' + no, squad: '' }))
  assert.deepEqual(autoSquads(rows, 3).map((r) => `${r.no}${r.squad}`), ['6C', '1A', '2A', '3A', '4B', '5B', '7C'])
})

test('랜덤으로 나눠도 조 인원은 최대 1명 차이, 줄 순서는 그대로', () => {
  let s = 1
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  const rows = Array.from({ length: 13 }, (_, i) => ({ no: i + 1, name: 'x', squad: '' }))
  const out = autoSquads(rows, 4, rand)
  assert.deepEqual(out.map((r) => r.no), rows.map((r) => r.no))
  const size = (q) => out.filter((r) => r.squad === q).length
  assert.deepEqual(['A', 'B', 'C', 'D'].map(size), [4, 3, 3, 3])
  assert.notDeepEqual(out.map((r) => r.squad), autoSquads(rows, 4).map((r) => r.squad))
})

test('조 개수를 안 주면 5명 안팎으로 나눈다', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ no: i + 1, name: 'x', squad: '' }))
  assert.deepEqual([...new Set(autoSquads(rows).map((r) => r.squad))], ['A', 'B', 'C'])
})

test('실력은 선택: H/M/L 또는 없음, 이상한 값은 없음으로', () => {
  const base = { grade: 2, cls: 3, no: 1, name: '가', squad: 'A' }
  assert.equal(sanitizeRoster([{ ...base, skill: 'H' }])[0].skill, 'H')
  assert.equal(sanitizeRoster([{ ...base, skill: 'X' }])[0].skill, null)
  assert.equal(sanitizeRoster([base])[0].skill, null)
})

test('실력 고르게: 조마다 상·중·하가 섞이고 인원 차이는 1명 이하', () => {
  const sk = 'HHHHMMMMMLLLL'
  const rows = [...sk].map((s, i) => ({ no: i + 1, name: 'x' + i, squad: '', skill: s }))
  const out = balancedSquads(rows, 4)
  const by = (q) => out.filter((r) => r.squad === q)
  const sizes = 'ABCD'.split('').map((q) => by(q).length)
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, String(sizes))
  for (const s of 'HML') {
    const c = 'ABCD'.split('').map((q) => by(q).filter((r) => r.skill === s).length)
    assert.ok(Math.max(...c) - Math.min(...c) <= 1, s + String(c))
  }
  assert.deepEqual(out.map((r) => r.no), rows.map((r) => r.no))   // 줄 순서는 그대로
})

test('기록으로 실력 채우기: 반 안에서 위 1/3 상, 아래 1/3 하, 기록 없으면 그대로', () => {
  const rows = [1, 2, 3, 4, 5, 6, 7].map((no) => ({ id: '2-3-' + no, no, name: 'x', squad: 'A', skill: no === 7 ? 'H' : null }))
  const rec = (no, hits) => ({ sid: '2-3-' + no, mode: 'practice', clays: 10, hits })
  const recs = [rec(1, 9), rec(2, 8), rec(3, 5), rec(4, 5), rec(5, 2), rec(6, 1), { sid: '2-3-6', mode: 'stage', clays: 10, hits: 10 }]
  assert.deepEqual(skillsFromRecords(rows, recs).map((r) => r.skill), ['H', 'H', 'M', 'M', 'L', 'L', 'H'])
})
