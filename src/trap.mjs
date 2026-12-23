// 트랩 클레이 비행, Blender 카메라와 같은 투영, 산탄 판정. 좌표는 Blender 그대로(x 오른쪽, y 앞, z 위, 미터)
const rad = Math.PI / 180
const G = 9.81
const LIFT = 0.55        // 클레이는 원반이라 활공한다: 중력의 절반 남짓을 양력이 받친다
const DRAG = 0.006
const STEP = 1 / 60
const LIFE = 4
const PELLET = 400       // 산탄 속도 m/s
const CLAY_R = 0.055

const add = (a, b) => a.map((n, i) => n + b[i])
const sub = (a, b) => a.map((n, i) => n - b[i])
const mul = (a, k) => a.map((n) => n * k)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const norm = (a) => mul(a, 1 / len(a))

const SPREAD = { center: [-10, 10], left: [-35, -10], right: [10, 35] }

// wind: 옆(x)으로 미는 가속도(m/s²). 스테이지 높은 단계에서만 0이 아니다
export function launchClay({ dir, rand, speed = 30, wind = 0 }) {
  const [lo, hi] = SPREAD[dir]
  const th = (lo + rand() * (hi - lo)) * rad
  const el = (8 + rand() * 4) * rad
  return { p0: [0, 15, 0.9], v0: [speed * Math.cos(el) * Math.sin(th), speed * Math.cos(el) * Math.cos(th), speed * Math.sin(el)], wind }
}

export function clayAt(clay, tSec) {
  let p = clay.p0, v = clay.v0, t = 0
  while (t < tSec && t < LIFE) {
    const dt = Math.min(STEP, tSec - t)
    const a = add([clay.wind ?? 0, 0, -G * (1 - LIFT)], mul(v, -DRAG * len(v)))
    v = add(v, mul(a, dt)); p = add(p, mul(v, dt)); t += dt
    if (p[2] < 0) return { pos: p, alive: false }
  }
  return { pos: p, alive: tSec <= LIFE }
}

// Blender 오일러 XYZ: R = Rz·Ry·Rx. 카메라는 로컬 -Z를 보고 +Y가 위
function camBasis(cam) {
  const [x, y, z] = cam.rotEulerXYZ
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)]
  const R = [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ]
  const col = (j) => [R[0][j], R[1][j], R[2][j]]
  const [W] = cam.resolution
  return { right: col(0), up: col(1), fwd: mul(col(2), -1), f: (cam.lensMm / cam.sensorMm) * W }
}

export function project(cam, pos) {
  const { right, up, fwd, f } = camBasis(cam)
  const rel = sub(pos, cam.pos)
  const depth = dot(rel, fwd)
  if (depth <= 0) return null
  const [W, H] = cam.resolution
  return { px: W / 2 + (f * dot(rel, right)) / depth, py: H / 2 - (f * dot(rel, up)) / depth, depth }
}

// u, v는 화면 중심 0, 가장자리 ±1 (aim.mjs와 같은 약속)
export function rayFromScreen(cam, u, v) {
  const { right, up, fwd, f } = camBasis(cam)
  const [W, H] = cam.resolution
  const dir = add(fwd, add(mul(right, (u * W) / 2 / f), mul(up, (v * H) / 2 / f)))
  return { origin: cam.pos, dir: norm(dir) }
}

export function judgeShot({ clay, tSec, ray, patternScale = 1, lead = true }) {
  const now = clayAt(clay, tSec)
  const d = len(sub(now.pos, ray.origin))
  const target = lead ? clayAt(clay, tSec + d / PELLET) : now
  const tAt = lead ? tSec + d / PELLET : tSec   // 산탄이 클레이 자리에 닿는 시각(빗나감 방향 계산용)
  if (!target.alive) return { hit: false, smoke: false, missM: Infinity, patternR: 0, dist: d, tAt }
  const rel = sub(target.pos, ray.origin)
  const along = dot(rel, ray.dir)
  const m = along > 0 ? len(sub(rel, mul(ray.dir, along))) : Infinity
  let r = 0.0125 * d * patternScale
  if (d > 35) r *= Math.max(0, 1 - (d - 35) / 15)   // 멀어지면 산탄이 성겨져 실제로 맞는 원이 줄어든다
  const hit = r > 0 && m <= r + CLAY_R
  return { hit, smoke: hit && m <= 0.2 * r, missM: hit ? 0 : Math.max(0, m - r - CLAY_R), patternR: r, dist: d, tAt }
}
