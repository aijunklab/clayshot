// 블렌더로 뽑은 총구 불꽃과 연기(blender/muzzle.py) 재생: 20장을 5칸씩 4줄로 붙인 그림. 앞 4장이 불꽃, 나머지가 연기
export const BLAST_W = 360, BLAST_H = 270
const N = 20
// 불꽃은 한 장에 32ms로 번쩍, 연기는 75ms로 천천히. 다 끝나면 N 이상
export const blastFrame = (ms) => (ms < 128 ? Math.max(0, ms) / 32 : 4 + (ms - 128) / 75)
export const BLAST_MS = 128 + 75 * (N - 4)

// 그림을 미리 펼쳐 캔버스에 옮겨 둔다. 처음 쓰는 순간 펼치면 첫 발에서 화면이 멈칫한다. 같은 그림은 한 번만
const sheets = new Map()
export function loadSheet(src) {
  if (sheets.has(src)) return sheets.get(src)
  const c = document.createElement('canvas'), img = new Image(); c.ready = false; sheets.set(src, c); img.src = src
  img.decode().then(() => { c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); c.ready = true }).catch(() => {})
  return c
}

// ms 시점의 그림(캔버스)을 돌려준다. 옆 장끼리 섞어서 20장으로도 연기가 끊기지 않는다
export function createBlast(src) {
  const sheet = loadSheet(src)
  const c = document.createElement('canvas'); c.width = BLAST_W; c.height = BLAST_H
  const x = c.getContext('2d')
  return (ms) => {
    const f = blastFrame(ms), i = Math.floor(f)
    if (!sheet.ready || f >= N) return null
    x.clearRect(0, 0, BLAST_W, BLAST_H); x.globalCompositeOperation = 'lighter'
    for (const [k, a] of [[i, 1 - (f - i)], [i + 1, f - i]]) if (k < N) { x.globalAlpha = a; x.drawImage(sheet, (k % 5) * BLAST_W, Math.floor(k / 5) * BLAST_H, BLAST_W, BLAST_H, 0, 0, BLAST_W, BLAST_H) }
    return c
  }
}
