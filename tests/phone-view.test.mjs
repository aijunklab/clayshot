import { test } from 'node:test'
import assert from 'node:assert/strict'
import { phoneView } from '../src/phone-view.mjs'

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
test('aim offers button call as fallback', () => assert.equal(phoneView({ phase: 'aim' }).button, '버튼으로 부르기'))
test('pull shows 풀', () => assert.equal(phoneView({ phase: 'pull' }).title, '풀!'))
test('zero tells to aim the phone itself at the target', () => {
  const v = phoneView({ phase: 'zero', shotsLeft: 2 })
  assert.match(v.title, /영점사격 2\/3/)
  assert.match(v.body, /표적/)
})
