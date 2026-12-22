// 준비 동작: 총구를 위로 세움(귀 옆) → 화면 쪽으로 견착 → 잠깐 멈춤 = 클레이 부르기
import { aimAngles } from './aim.mjs'

const angleBetween = (p, q) => Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])))

export function createGesture({ upZ = 0.87, aimPitchMax = 0.44, stillSpeed = 0.35, stillMs = 300 } = {}) {
  let state, prev, prevT, stillSince, fired
  const reset = () => { state = 'idle'; prev = null; prevT = 0; stillSince = null; fired = false }
  reset()

  function feed(forward, center, tMs) {
    const speed = prev && tMs > prevT ? angleBetween(forward, prev) / ((tMs - prevT) / 1000) : Infinity
    prev = forward; prevT = tMs
    if (forward[2] > upZ) { state = 'raised'; stillSince = null; return state }
    if (state === 'raised' && Math.abs(aimAngles(forward, center).pitch) < aimPitchMax) state = 'mounted'
    if (state !== 'mounted') return state
    if (speed >= stillSpeed) { stillSince = null; return state }
    if (stillSince === null) stillSince = tMs
    if (!fired && tMs - stillSince >= stillMs) { fired = true; return 'ready' }
    return state
  }
  return { feed, reset }
}
