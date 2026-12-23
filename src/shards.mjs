// 클레이 깨짐: 블렌더로 뽑은 조각(blender/shards.py)이 붙어 있던 자리에서 돌며 흩어진다. 첫 화면과 사격장이 함께 쓴다
const TILE = 176, STEPS = 24, G = 6.5   // G: 중력(클레이 반지름/초²)
// 조각마다 [칸 너비, 붙어 있던 자리 x, y]. 단위는 클레이 반지름. blender/shards.py가 만든 값 그대로
export const SHARDS = [[1.3121, -0.4135, -0.4999], [1.165, 0.3721, -0.6322], [1.2387, -0.6824, -0.0154], [0.9804, -0.0383, -0.2737], [1.1885, 0.6414, -0.1403], [0.9533, -0.2475, 0.0849], [1.1977, -0.3336, 0.5146], [1.1006, 0.3962, 0.28]]

// 큰 조각 8개 + 잔 조각 chips개. big이 false면(가루가 된 정중앙 명중) 잔 조각만. drift: 산탄에 밀리는 가로 속도
export function shatter({ x, y, R, rot = 0, chips = 24, big = true, drift = 0.5, rand = Math.random }) {
  const c = Math.cos(rot), s = Math.sin(rot)
  const piece = (tile, scale, v0, v1) => {
    const [w, ox, oy] = SHARDS[tile], dx = ox * c - oy * s, dy = ox * s + oy * c
    const a = Math.atan2(dy, dx) + (rand() - 0.5) * (scale < 1 ? 2.4 : 0.6), v = (v0 + rand() * v1) * R
    return { tile, x: x + dx * R, y: y + dy * R, w: w * R * scale, vx: Math.cos(a) * v + drift * R, vy: Math.sin(a) * v - 1.1 * R, g: G * R, turn: 0, spin: (rand() < 0.5 ? -1 : 1) * (0.6 + rand() * 0.9) / Math.sqrt(scale), rot, vr: (rand() - 0.5) * 3, age: 0, life: (scale < 1 ? 0.7 : 1.05) + rand() * 0.35 }
  }
  const out = big ? SHARDS.map((_, i) => piece(i, 1, 1.3, 1.9)) : []
  for (let i = 0; i < chips; i++) out.push(piece(i % SHARDS.length, 0.1 + rand() * 0.22, 1.5, 4))
  return out
}

export function stepShard(p, dt) {
  p.age += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.turn += p.spin * dt; p.rot += p.vr * dt
  return p.age < p.life
}

// 구르는 정도(turn: 바퀴 수)를 24칸 중 하나로
export const tumbleStep = (turn) => ((Math.floor(turn * STEPS) % STEPS) + STEPS) % STEPS

export function drawShard(ctx, sheet, p) {
  if (!sheet?.naturalWidth) return
  ctx.save(); ctx.globalAlpha = Math.min(1, (1 - p.age / p.life) * 4)
  ctx.translate(p.x, p.y); ctx.rotate(p.rot)
  ctx.drawImage(sheet, tumbleStep(p.turn) * TILE, p.tile * TILE, TILE, TILE, -p.w / 2, -p.w / 2, p.w, p.w)
  ctx.restore()
}
