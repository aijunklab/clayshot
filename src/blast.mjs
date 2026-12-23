// 블렌더로 뽑은 총구 불꽃과 연기(blender/muzzle.py) 재생: 20장을 5칸씩 4줄로 붙인 그림. 앞 4장이 불꽃, 나머지가 연기
export const BLAST_W = 360, BLAST_H = 270
const N = 20
// 불꽃은 한 장에 32ms로 번쩍, 연기는 75ms로 천천히. 다 끝나면 N 이상
export const blastFrame = (ms) => (ms < 128 ? Math.max(0, ms) / 32 : 4 + (ms - 128) / 75)
export const BLAST_MS = 128 + 75 * (N - 4)

// ms 시점의 그림(캔버스)을 돌려준다. 옆 장끼리 섞어서 20장으로도 연기가 끊기지 않는다
export function createBlast(src) {
  const sheet = new Image(); sheet.src = src
  const c = document.createElement('canvas'); c.width = BLAST_W; c.height = BLAST_H
  const x = c.getContext('2d')
  return (ms) => {
    const f = blastFrame(ms), i = Math.floor(f)
    if (!sheet.naturalWidth || f >= N) return null
    x.clearRect(0, 0, BLAST_W, BLAST_H); x.globalCompositeOperation = 'lighter'
    for (const [k, a] of [[i, 1 - (f - i)], [i + 1, f - i]]) if (k < N) { x.globalAlpha = a; x.drawImage(sheet, (k % 5) * BLAST_W, Math.floor(k / 5) * BLAST_H, BLAST_W, BLAST_H, 0, 0, BLAST_W, BLAST_H) }
    return c
  }
}
