import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFakeSignal, deadRtc, tick } from './fake-signal.mjs'
import { hostLink, phoneLink } from '../src/link.mjs'

function manualTimer() {
  const fns = []
  return { setTimer: (fn) => { fns.push(fn); return fns.length }, fire: () => fns.splice(0).forEach((f) => f()) }
}

test('falls back to relay after timeout', async () => {
  const signal = createFakeSignal(), clock = manualTimer()
  const got = [], modes = []
  hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage: (id, m) => got.push([id, m]) })
  const phone = phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode: (m) => modes.push(m), setTimer: clock.setTimer })
  await tick(); await tick()
  assert.deepEqual(modes, [])
  clock.fire(); await tick()
  assert.deepEqual(modes, ['relay'])
  phone.send({ t: 'fire', seq: 1 }); await tick()
  assert.deepEqual(got, [['p1', { t: 'fire', seq: 1 }]])
})

test('host reply reaches phone over relay', async () => {
  const signal = createFakeSignal(), clock = manualTimer()
  const got = []
  const host = hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage() {} })
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage: (m) => got.push(m), onMode() {}, setTimer: clock.setTimer })
  await tick(); clock.fire(); await tick()
  host.send('p1', { t: 'result', seq: 1, hit: true, smoke: false }); await tick()
  assert.deepEqual(got, [{ t: 'result', seq: 1, hit: true, smoke: false }])
})

test('relay aim overwrites instead of piling up', async () => {
  const signal = createFakeSignal(), clock = manualTimer()
  const aims = []
  hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage: (id, m) => m.t === 'aim' && aims.push(m) })
  const phone = phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode() {}, setTimer: clock.setTimer })
  await tick(); clock.fire(); await tick()
  for (let i = 0; i < 100; i++) phone.send({ t: 'aim', yaw: i / 1000, pitch: 0 })
  await tick()
  assert.deepEqual(Object.keys(signal.root.clayshot['123456'].relay.p1.up), ['aim'])
  assert.equal(aims.at(-1).yaw, 0.099)
})

test('rejoin keeps peer id', async () => {
  const signal = createFakeSignal()
  const peers = []
  hostLink({ code: '123456', signal, rtc: deadRtc, onPeer: (id) => peers.push(id), onMessage() {} })
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode() {}, setTimer: () => 0 }).close()
  await tick()
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode() {}, setTimer: () => 0 })
  await tick(); await tick()
  assert.deepEqual(peers, ['p1'])
})

test('host close removes the room', async () => {
  const signal = createFakeSignal()
  const host = hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage() {} })
  await tick()
  assert.ok(signal.root.clayshot['123456'])
  await host.close()
  assert.equal(signal.root.clayshot['123456'], undefined)
})
