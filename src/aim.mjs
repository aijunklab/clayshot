// 핸드폰 방향 센서 → 조준 각도 → 큰 화면 좌표
const rad = Math.PI / 180

// W3C deviceorientation(ZXY)의 회전을 기기 윗변(+Y, 총구)에 적용한 결과. 좌우로 뉘는 gamma는 총구 방향을 바꾸지 않는다
export function forwardFromOrientation(alpha, beta, gamma) {
  const a = alpha * rad, b = beta * rad
  return [-Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)]
}

const heading = (f) => Math.atan2(f[0], f[1])
const elevation = (f) => Math.asin(Math.max(-1, Math.min(1, f[2])))
export const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x))

export function aimAngles(forward, center) {
  return { yaw: wrap(heading(forward) - heading(center)), pitch: elevation(forward) - elevation(center) }
}

export function screenGeometry({ widthM, distanceM, aspect = 16 / 9 }) {
  return { widthM, heightM: widthM / aspect, distanceM }
}

// 화면 끝을 겨누면 조준점도 화면 끝: 실제 시선 기하 그대로
// 90°를 넘기면 tan 부호가 뒤집혀 조준점이 반대편으로 튄다 (폰을 세워 들면 생김)
const LIMIT = Math.PI / 2 - 0.01
const limit = (x) => Math.max(-LIMIT, Math.min(LIMIT, x))

export function anglesToScreen({ yaw: y0, pitch: p0 }, geo) {
  const yaw = limit(y0), pitch = limit(p0)
  const u = (geo.distanceM * Math.tan(yaw)) / (geo.widthM / 2)
  const v = (geo.distanceM * Math.tan(pitch)) / (geo.heightM / 2)
  return { u, v, inside: Math.abs(u) <= 1 && Math.abs(v) <= 1 }
}

export function clampToScreen({ u, v }) {
  const c = (n) => Math.max(-1, Math.min(1, n))
  return { u: c(u), v: c(v) }
}

// 손떨림 보정 (One Euro 필터): 가만히 겨눌 땐 강하게 눌러 주고, 크게 휘두를 땐 거의 바로 따라간다
export function createAimFilter({ minCutoff = 1.0, beta = 2.0, dCutoff = 1.0 } = {}) {
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
  const axis = () => {
    let x = null, dx = 0
    return (v, dt) => {
      if (x === null || dt <= 0) { x = v; return x }
      dx += alpha(dCutoff, dt) * ((v - x) / dt - dx)
      x += alpha(minCutoff + beta * Math.abs(dx), dt) * (v - x)
      return x
    }
  }
  let yaw = axis(), pitch = axis(), last = null
  return {
    feed(a, tMs) {
      const dt = last === null ? 0 : (tMs - last) / 1000
      last = tMs
      return { yaw: yaw(a.yaw, dt), pitch: pitch(a.pitch, dt) }
    },
    reset() { yaw = axis(); pitch = axis(); last = null },
  }
}

// 큰 화면 총 그림의 자리(px, 1920×1080)와 기울기(rad): 총열을 늘인 선이 늘 조준점을 지난다.
// 총이 조준점을 85%만 따라가고 나머지는 기울기로 맞춘다. 조준점이 총구 가까이 내려오면 총이 눕지 않게 기울기를 줄인다
export function gunPose({ px, py }) {
  const x = 960 + (px - 960) * 0.85, y = 1080 + (py - 540) * 0.1
  return { x, y, rot: Math.atan2(px - x, Math.max(500, y - py)) }
}

// 화면 위 한 점을 겨누는 각도 (anglesToScreen의 역): 영점을 트랩하우스 위에 맞출 때 쓴다
export function screenToAngles({ u, v }, geo) {
  return { yaw: Math.atan((u * geo.widthM) / 2 / geo.distanceM), pitch: Math.atan((v * geo.heightM) / 2 / geo.distanceM) }
}
