import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeMessage } from '../src/protocol.mjs'

test('accepts aim', () => assert.deepEqual(sanitizeMessage({ t: 'aim', yaw: 0.1, pitch: -0.2 }), { t: 'aim', yaw: 0.1, pitch: -0.2 }))
test('accepts fire and drops extra fields', () => assert.deepEqual(sanitizeMessage({ t: 'fire', seq: 3, evil: 1 }), { t: 'fire', seq: 3 }))
test('accepts result', () => assert.deepEqual(sanitizeMessage({ t: 'result', seq: 1, hit: true, smoke: false }), { t: 'result', seq: 1, hit: true, smoke: false }))
test('rejects unknown type', () => assert.equal(sanitizeMessage({ t: 'boom' }), null))
test('rejects NaN aim', () => assert.equal(sanitizeMessage({ t: 'aim', yaw: NaN, pitch: 0 }), null))
test('rejects huge aim', () => assert.equal(sanitizeMessage({ t: 'aim', yaw: 1e9, pitch: 0 }), null))
test('rejects string aim', () => assert.equal(sanitizeMessage({ t: 'aim', yaw: '0.1', pitch: 0 }), null))
test('rejects bad seq', () => {
  assert.equal(sanitizeMessage({ t: 'fire', seq: -1 }), null)
  assert.equal(sanitizeMessage({ t: 'fire', seq: 1.5 }), null)
  assert.equal(sanitizeMessage({ t: 'fire', seq: 10000 }), null)
})
test('rejects non objects', () => {
  assert.equal(sanitizeMessage(null), null)
  assert.equal(sanitizeMessage('aim'), null)
})
test('accepts state with known phase only', () => {
  assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'flying' }), { t: 'state', phase: 'flying' })
  assert.equal(sanitizeMessage({ t: 'state', phase: 'party' }), null)
})
test('accepts pull state', () => assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'pull' }), { t: 'state', phase: 'pull' }))
test('accepts aim state (host sends the shooter back to aiming)', () => assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'aim' }), { t: 'state', phase: 'aim' }))
test('accepts zero state', () => assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'zero' }), { t: 'state', phase: 'zero' }))

test('명단 메시지: 60명까지, 이름표 30자까지', () => {
  const list = (n, label = '1번 김서준') => Array.from({ length: n }, (_, i) => ({ id: `2-3-${i + 1}`, label, taken: false }))
  assert.equal(sanitizeMessage({ t: 'roster', cls: '2학년 3반', list: list(60) }).list.length, 60)
  assert.equal(sanitizeMessage({ t: 'roster', cls: '2학년 3반', list: list(61) }), null)
  assert.equal(sanitizeMessage({ t: 'roster', cls: '2학년 3반', list: list(1, 'x'.repeat(31)) }), null)
  assert.equal(sanitizeMessage({ t: 'roster', cls: '2학년 3반', list: [{ id: 1, label: 'a', taken: false }] }), null)
})

test('이름 고르기와 자리 메시지', () => {
  assert.deepEqual(sanitizeMessage({ t: 'pick', id: '2-3-1', x: 1 }), { t: 'pick', id: '2-3-1' })
  assert.equal(sanitizeMessage({ t: 'pick', id: 'x'.repeat(13) }), null)
  const seat = { t: 'seat', name: '김서준', squad: 'A', pad: 2, turn: true, note: '' }
  assert.deepEqual(sanitizeMessage(seat), seat)
  assert.deepEqual(sanitizeMessage({ ...seat, pad: null, turn: false }).pad, null)
  assert.equal(sanitizeMessage({ ...seat, pad: 7 }), null)
  assert.equal(sanitizeMessage({ ...seat, note: 'x'.repeat(41) }), null)
  assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'wait' }), { t: 'state', phase: 'wait' })
})

test('me: 내 기록은 정해진 모양의 글자·숫자만 통과', () => {
  const ok = { t: 'me', head: '김서준, 오늘 연습 보통', big: '70%', sub: '10개 중 7개 명중', days: [{ d: '12.1', r: 40, l: '보통' }], bests: [{ k: '최고 명중률', v: '80%', d: '12.15' }] }
  assert.deepEqual(sanitizeMessage(ok), ok)
  assert.equal(sanitizeMessage({ ...ok, days: [{ d: '<svg>', r: 40, l: '보통' }] }), null)
  assert.equal(sanitizeMessage({ ...ok, days: [{ d: '12.1', r: 140, l: '보통' }] }), null)
  assert.equal(sanitizeMessage({ ...ok, days: [{ d: '12.1', r: 40, l: '"onload' }] }), null)
  assert.equal(sanitizeMessage({ ...ok, days: Array(21).fill(ok.days[0]) }), null)
  assert.deepEqual(sanitizeMessage({ t: 'unpick' }), { t: 'unpick' })
})

test('stage: 단계 통과·멈춤 알림', () => {
  assert.deepEqual(sanitizeMessage({ t: 'stage', n: 3, ok: true }), { t: 'stage', n: 3, ok: true })
  assert.equal(sanitizeMessage({ t: 'stage', n: 11, ok: true }), null)
  assert.equal(sanitizeMessage({ t: 'stage', n: 3, ok: 'y' }), null)
})

test('coach·cv: 코치 화면과 체크 결과', () => {
  const c = { t: 'coach', name: '김서준', items: ['견착하고 멈췄나요', '따라갔나요'] }
  assert.deepEqual(sanitizeMessage(c), c)
  assert.equal(sanitizeMessage({ ...c, items: ['a', 'b', 'c', 'd'] }), null)
  assert.deepEqual(sanitizeMessage({ t: 'cv', v: [true, false, true] }), { t: 'cv', v: [true, false, true] })
  assert.equal(sanitizeMessage({ t: 'cv', v: [1] }), null)
})

test('result의 빗나간 방향과 me의 코치 의견은 있어도 없어도 된다', () => {
  assert.deepEqual(sanitizeMessage({ t: 'result', seq: 1, hit: false, smoke: false, miss: 'behind' }), { t: 'result', seq: 1, hit: false, smoke: false, miss: 'behind' })
  assert.deepEqual(sanitizeMessage({ t: 'result', seq: 1, hit: true, smoke: false }), { t: 'result', seq: 1, hit: true, smoke: false })
  assert.equal(sanitizeMessage({ t: 'result', seq: 1, hit: false, smoke: false, miss: '<b>' }), null)
  const me = { t: 'me', head: 'a', big: '1%', sub: 's', days: [], bests: [], coach: '코치 의견: 따라가기 2번 다시' }
  assert.deepEqual(sanitizeMessage(me), me)
})

test('state: 1대1이면 발 수와 내 조준점 색이 붙는다', () => {
  assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'flying', shots: 1, tint: 'blue' }), { t: 'state', phase: 'flying', shots: 1, tint: 'blue' })
  assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'wait' }), { t: 'state', phase: 'wait' })
  assert.equal(sanitizeMessage({ t: 'state', phase: 'flying', tint: 'pink' }), null)
  assert.equal(sanitizeMessage({ t: 'state', phase: 'flying', shots: 3 }), null)
})

test('관전 예측 메시지', () => {
  assert.deepEqual(sanitizeMessage({ t: 'g', v: true, x: 1 }), { t: 'g', v: true })
  assert.equal(sanitizeMessage({ t: 'g', v: 'yes' }), null)
  assert.deepEqual(sanitizeMessage({ t: 'guess', name: '김서준', pad: 1, pts: 30 }), { t: 'guess', name: '김서준', pad: 1, pts: 30 })
  assert.equal(sanitizeMessage({ t: 'guess', name: '김서준', pad: 9, pts: 30 }), null)
  assert.deepEqual(sanitizeMessage({ t: 'gres', name: '김', hit: true, ok: null, pts: 0, right: 3, n: 5 }), { t: 'gres', name: '김', hit: true, ok: null, pts: 0, right: 3, n: 5 })
  assert.equal(sanitizeMessage({ t: 'gres', name: '김', hit: true, ok: 1, pts: 0, right: 3, n: 5 }), null)
})
test('state: 장전 신호는 true만 통과', () => {
  assert.deepEqual(sanitizeMessage({ t: 'state', phase: 'aim', load: true }), { t: 'state', phase: 'aim', load: true })
  assert.equal(sanitizeMessage({ t: 'state', phase: 'aim', load: 'x' }), null)
})

test('다시 붙은 폰의 영점 묻고 답하기', () => {
  assert.deepEqual(sanitizeMessage({ t: 'zq' }), { t: 'zq' })
  assert.deepEqual(sanitizeMessage({ t: 'za', ok: true }), { t: 'za', ok: true })
  assert.equal(sanitizeMessage({ t: 'za' }), null)
})
