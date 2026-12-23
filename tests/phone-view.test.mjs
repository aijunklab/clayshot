import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GUN, gunFrame, phoneView } from '../src/phone-view.mjs'

test('noSensorMessage', () => {
  const v = phoneView({ phase: 'nosensor' })
  assert.match(v.body, /예비 기기/)
  assert.equal(v.button, undefined)
})
test('perm asks to turn on the sensor', () => assert.equal(phoneView({ phase: 'perm' }).button, '센서 켜기'))
test('calib tells to aim above the trap house', () => assert.match(phoneView({ phase: 'calib' }).body, /트랩하우스 위/))
test('flying shows two shots left', () => assert.match(phoneView({ phase: 'flying', shotsLeft: 2 }).body, /2발/))
test('result smoke shows 스모크볼', () => assert.equal(phoneView({ phase: 'result', result: { hit: true, smoke: true } }).title, '스모크볼'))
test('result hit shows 명중', () => assert.equal(phoneView({ phase: 'result', result: { hit: true, smoke: false } }).title, '명중'))
test('result miss shows 실중', () => assert.equal(phoneView({ phase: 'result', result: { hit: false, smoke: false } }).title, '실중'))
test('aim: 장전할 때는 할 일을, 닫힌 뒤엔 누르면 풀', () => {
  assert.equal(phoneView({ phase: 'aim' }).title, '누르면 풀!')
  assert.equal(phoneView({ phase: 'aim' }).button, undefined)
  assert.equal(phoneView({ phase: 'aim', load: { shells: 1, close: 0 } }).title, '탄 두 발을 넣어요')
  assert.equal(phoneView({ phase: 'aim', load: { shells: 2, close: 0 } }).title, '총을 닫아요')
  assert.equal(phoneView({ phase: 'aim', load: { shells: 2, close: 0.5 } }).title, '')
})
test('gunFrame: 탄 수와 닫힌 만큼에 맞는 그림', () => {
  assert.equal(GUN[gunFrame({ shells: 0, close: 0 })], 'g52-0')
  assert.equal(GUN[gunFrame({ shells: 1, close: 0 })], 'g52-1')
  assert.equal(GUN[gunFrame({ shells: 2, close: 0 })], 'g52-2')
  assert.equal(GUN[gunFrame({ shells: 2, close: 0.5 })], 'g26-2')
  assert.equal(GUN[gunFrame(null)], 'g0-2')
})
test('pull shows 풀', () => assert.equal(phoneView({ phase: 'pull' }).title, '풀!'))
test('zero tells to aim the phone itself at the target', () => {
  const v = phoneView({ phase: 'zero', shotsLeft: 2 })
  assert.match(v.title, /영점사격 2\/3/)
  assert.match(v.body, /표적/)
})

test('이름 고르기, 대기, 차례 화면', () => {
  assert.equal(phoneView({ phase: 'pick' }).title, '내 이름 고르기')
  assert.equal(phoneView({ phase: 'wait', seat: { squad: 'B', note: '' } }).title, 'B조 대기 중')
  assert.equal(phoneView({ phase: 'wait', seat: { squad: 'B', note: '1번 사대 차례' } }).body, '1번 사대 차례')
  const t = phoneView({ phase: 'turn', seat: { pad: 2 } })
  assert.equal(t.title, '2번 사대로 가세요')
  assert.equal(t.button, '사대에 섰어요')
})

test('me: 내 기록 화면은 제목·설명 없이 기록 영역만', () => {
  assert.deepEqual(phoneView({ phase: 'me' }), { title: '', body: '' })
})

test('result + 단계 알림: 통과·멈춤이 제목', () => {
  assert.equal(phoneView({ phase: 'result', result: { hit: true }, lv: { n: 3, ok: true } }).title, '3단계 통과!')
  assert.equal(phoneView({ phase: 'result', result: { hit: false }, lv: { n: 5, ok: false } }).title, '5단계에서 멈춤')
})

test('실중이면 어디로 빗나갔는지와 고칠 점', () => {
  assert.equal(phoneView({ phase: 'result', result: { hit: false, miss: 'behind' } }).title, '늦었어요')
  assert.match(phoneView({ phase: 'result', result: { hit: false, miss: 'behind' } }).body, /앞을/)
  assert.equal(phoneView({ phase: 'result', result: { hit: false, miss: 'high' } }).title, '위를 쐈어요')
  assert.match(phoneView({ phase: 'result', result: { hit: false, miss: 'high' } }).body, /아래로/)
  assert.equal(phoneView({ phase: 'result', result: { hit: false } }).body, '클레이가 그대로 날아갔어요.')
})

test('coach: 코치하기 화면', () => {
  assert.equal(phoneView({ phase: 'coach', coach: { name: '김서준' } }).title, '김서준 코치하기')
})

test('1대1: 폰에 내 조준점 색', () => {
  assert.equal(phoneView({ phase: 'pull', tint: 'red' }).title, '내 조준점은 빨강')
  assert.match(phoneView({ phase: 'flying', tint: 'blue', shotsLeft: 1 }).body, /파랑.*1발/)
})

test('관전 예측 화면', () => {
  const g = { name: '김서준', pad: 1, pts: 30 }
  assert.equal(phoneView({ phase: 'guess', guess: g }).title, '1번 김서준, 맞힐까?')
  assert.match(phoneView({ phase: 'guess', guess: { ...g, closed: true } }).body, /못 골랐어요/)
  assert.equal(phoneView({ phase: 'gres', gres: { name: '김서준', hit: true, ok: true, pts: 40, right: 3, n: 5 } }).title, '예측 성공! +10')
  assert.match(phoneView({ phase: 'gres', gres: { name: '김서준', hit: false, ok: null, pts: 0, right: 3, n: 5 } }).body, /5명 중 3명/)
})

test('영점 3발을 다 쏘면 4/3이 아니라 결과를 보라고 한다', () => {
  assert.match(phoneView({ phase: 'zero', shotsLeft: 1 }).title, /3\/3/)
  const v = phoneView({ phase: 'zero', shotsLeft: 0 })
  assert.doesNotMatch(v.title, /4\/3/); assert.match(v.title, /다 쐈어요/); assert.match(v.body, /큰 화면/)
})
