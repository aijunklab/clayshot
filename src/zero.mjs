// 영점사격: 표적 3개를 핸드폰으로 겨눠 쏘고, 탄착으로 영점과 감도를 보정한다
// 보정 모델: 화면 각도 = k × 핸드폰 각도 + b (k는 좌우·상하 공통 감도, b는 축별 영점)
import { wrap } from './aim.mjs'

const GROUP_MAX_CM = 15
const K_RANGE = [0.5, 2]
const SIDE_U = 0.55

export const zeroTargets = (hold) => [{ u: hold.u, v: hold.v }, { u: hold.u - SIDE_U, v: hold.v }, { u: hold.u + SIDE_U, v: hold.v }]

// 폰의 좌우 방향은 기준이 없어 기다리는 동안 흘러간다(상하는 중력이 잡아 준다).
// 지금 폰이 향한 쪽(a)을 화면의 yaw로 다시 잡는다. 감도와 상하 영점은 그대로
export const recenterYaw = (z, a, yaw) => ({ ...z, cy: a.yaw, by: yaw })

export const applyZero = (z, a) => ({ yaw: z.k * wrap(a.yaw - (z.cy ?? 0)) + z.by, pitch: z.k * a.pitch + z.bp })

// 각도 오차 → 화면 위 거리(cm)
const onScreenCm = (geo, t, p) => 100 * geo.distanceM * Math.hypot(Math.tan(t.yaw) - Math.tan(p.yaw), Math.tan(t.pitch) - Math.tan(p.pitch))
const toScreenPt = (geo, a) => [geo.distanceM * Math.tan(a.yaw), geo.distanceM * Math.tan(a.pitch)]

export function fitZero(samples, geo) {
  const n = samples.length
  const mean = (f) => samples.reduce((s, x) => s + f(x), 0) / n
  const ma = mean((s) => s.a.yaw), mt = mean((s) => s.t.yaw)
  const varA = mean((s) => (s.a.yaw - ma) ** 2)
  if (varA < 1e-6) return { ok: false, groupCm: Infinity }
  const k = mean((s) => (s.a.yaw - ma) * (s.t.yaw - mt)) / varA
  const z = { k, by: mt - k * ma, bp: mean((s) => s.t.pitch - k * s.a.pitch) }
  // 보정 뒤에도 남는 오차들을 한 점에 모아 본 탄착군 지름
  const res = samples.map((s) => { const p = applyZero(z, s.a), [tx, ty] = toScreenPt(geo, s.t), [px, py] = toScreenPt(geo, p); return [px - tx, py - ty] })
  let groupCm = 0
  for (const a of res) for (const b of res) groupCm = Math.max(groupCm, 100 * Math.hypot(a[0] - b[0], a[1] - b[1]))
  return { ...z, groupCm, ok: groupCm <= GROUP_MAX_CM && k >= K_RANGE[0] && k <= K_RANGE[1] }
}

export { onScreenCm }
