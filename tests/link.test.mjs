import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFakeSignal, deadRtc, controllableRtc, tick } from './fake-signal.mjs'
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

// 새로고침한 핸드폰은 화면을 처음부터 다시 그려야 하니 큰 화면이 명단·자리를 다시 보낼 수 있게 알려 준다
test('rejoin keeps peer id and tells the host again', async () => {
  const signal = createFakeSignal()
  const peers = []
  hostLink({ code: '123456', signal, rtc: deadRtc, onPeer: (id) => peers.push(id), onMessage() {} })
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode() {}, setTimer: () => 0 }).close()
  await tick()
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode() {}, setTimer: () => 0 })
  await tick(); await tick()
  assert.deepEqual(peers, ['p1', 'p1'])
})

test('host close removes its peers but keeps the room marker (rules only let it expire)', async () => {
  const signal = createFakeSignal()
  const host = hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage() {} })
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode() {}, setTimer: () => 0 })
  await tick(); await tick()
  await host.close()
  const room = signal.root.clayshot['123456']
  assert.equal(room.peers?.p1, undefined)
  assert.equal(room.relay?.p1, undefined)
})

test('phone falls back to relay when an open direct link drops (screen off)', async () => {
  const signal = createFakeSignal()
  const phoneRtc = controllableRtc()
  const got = [], modes = []
  hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage: (id, m) => got.push(m) })
  const phone = phoneLink({ code: '123456', peerId: 'p1', signal, rtc: phoneRtc.factory, onMessage() {}, onMode: (m) => modes.push(m), setTimer: () => 0 })
  await tick()
  phoneRtc.made[0].open()
  phoneRtc.made[0].drop()
  phone.send({ t: 'fire', seq: 2 }); await tick()
  assert.deepEqual(modes, ['direct', 'relay'])
  assert.deepEqual(got, [{ t: 'fire', seq: 2 }])
})

test('rejoining phone does not replay old relay messages', async () => {
  const signal = createFakeSignal(), clock = manualTimer()
  await signal.push('clayshot/123456/relay/p1/down', { t: 'state', phase: 'flying' })
  const got = []
  hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage() {} })
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage: (m) => got.push(m), onMode() {}, setTimer: clock.setTimer })
  await tick(); await tick(); clock.fire(); await tick()
  assert.deepEqual(got, [])
})

test('control messages sent before the link is up are delivered once it is', async () => {
  const signal = createFakeSignal(), clock = manualTimer()
  const got = []
  hostLink({ code: '123456', signal, rtc: deadRtc, onPeer() {}, onMessage: (id, m) => got.push(m) })
  const phone = phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage() {}, onMode() {}, setTimer: clock.setTimer })
  phone.send({ t: 'calib' }); phone.send({ t: 'ready' }); phone.send({ t: 'aim', yaw: 0, pitch: 0 })
  await tick(); await tick(); clock.fire(); await tick()
  assert.deepEqual(got, [{ t: 'calib' }, { t: 'ready' }])   // 지난 조준값은 의미 없어 버린다
})

test('host message sent right on join reaches the phone even before any link is up', async () => {
  const signal = createFakeSignal(), clock = manualTimer()
  const got = []
  const host = hostLink({ code: '123456', signal, rtc: deadRtc, onPeer: (id) => host.send(id, { t: 'pick', id: '2-3-1' }), onMessage() {} })
  phoneLink({ code: '123456', peerId: 'p1', signal, rtc: deadRtc, onMessage: (m) => got.push(m), onMode() {}, setTimer: clock.setTimer })
  await tick(); await tick(); await tick()
  assert.deepEqual(got, [{ t: 'pick', id: '2-3-1' }])
})

test('loadIce: 주소가 없거나 실패하면 false, 받으면 true', async () => {
  const { loadIce } = await import('../src/link.mjs')
  assert.equal(await loadIce(''), false)
  assert.equal(await loadIce('x', async () => { throw new Error('net') }), false)
  assert.equal(await loadIce('x', async () => ({ json: async () => ({ iceServers: [] }) })), false)
  assert.equal(await loadIce('x', async () => ({ json: async () => ({ iceServers: [{ urls: 'turn:turn.cloudflare.com:3478' }] }) })), true)
})
