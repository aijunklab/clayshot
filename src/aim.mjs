// 핸드폰 방향 센서 → 조준 각도 → 큰 화면 좌표
const rad = Math.PI / 180

// W3C deviceorientation(ZXY)의 회전을 기기 윗변(+Y, 총구)에 적용한 결과. 좌우로 뉘는 gamma는 총구 방향을 바꾸지 않는다
export function forwardFromOrientation(alpha, beta, gamma) {
  const a = alpha * rad, b = beta * rad
  return [-Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)]
}

const heading = (f) => Math.atan2(f[0], f[1])
const elevation = (f) => Math.asin(Math.max(-1, Math.min(1, f[2])))
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x))

export function aimAngles(forward, center) {
  return { yaw: wrap(heading(forward) - heading(center)), pitch: elevation(forward) - elevation(center) }
}

export function screenGeometry({ widthM, distanceM, aspect = 16 / 9 }) {
  return { widthM, heightM: widthM / aspect, distanceM }
}

// 화면 끝을 겨누면 조준점도 화면 끝: 실제 시선 기하 그대로
export function anglesToScreen({ yaw, pitch }, geo) {
  const u = (geo.distanceM * Math.tan(yaw)) / (geo.widthM / 2)
  const v = (geo.distanceM * Math.tan(pitch)) / (geo.heightM / 2)
  return { u, v, inside: Math.abs(u) <= 1 && Math.abs(v) <= 1 }
}

export function clampToScreen({ u, v }) {
  const c = (n) => Math.max(-1, Math.min(1, n))
  return { u: c(u), v: c(v) }
}
