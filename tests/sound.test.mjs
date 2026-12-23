import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSound } from '../src/sound.mjs'

test('탭해도 소리 시계가 멈춰 있으면 새로 만들고, 돌고 있으면 그대로 둔다', (t) => {
  let now = 0; const made = []
  t.mock.method(performance, 'now', () => now)
  globalThis.window = { AudioContext: class { constructor() { this.state = 'running'; this.currentTime = 0; made.push(this) } resume() { return Promise.resolve() } close() { this.closed = true; return Promise.resolve() } } }
  const s = createSound()
  s.unlock(true); now = 1000; s.unlock(); assert.equal(made.length, 1, '누르는 순간엔 새로 안 만든다')
  s.unlock(true); assert.equal(made.length, 2); assert.ok(made[0].closed)
  now = 2000; made[1].currentTime = 1; s.unlock(true); assert.equal(made.length, 2)
  delete globalThis.window
})
