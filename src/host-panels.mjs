// 첫 화면 위 메뉴의 패널: 수업 설정, 순위, 기록과 평가지. 이름 같은 사용자 입력은 textContent로만 넣는다
import { parseRoster, classesOf } from './roster.mjs'
import { toCsv, toBackup, fromBackup } from './records.mjs'
import { personRanking, classRanking, weekStart } from './ranking.mjs'
import { sanitizeSettings } from './settings.mjs'

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k in e) e[k] = v
    else e.setAttribute(k, v)
  }
  e.append(...kids.flat().filter((k) => k != null && k !== false))
  return e
}

let open = null
export function closePanel() {
  if (!open) return
  open.node.remove()
  removeEventListener('keydown', open.onKey)
  open.returnTo?.focus()
  open = null
}

// ctx: { host, getSettings, setSettings, getRoster, setRoster, getRecords, setRecords, grade(), toast, onChange }
export function openPanel(kind, ctx, returnTo) {
  closePanel()
  const titles = { setup: '수업 설정', rank: '순위', records: '기록과 평가지' }
  const body = el('div')
  const node = el('aside', { class: 'panel', role: 'dialog', 'aria-label': titles[kind] },
    el('button', { type: 'button', class: 'x', textContent: '닫기', onclick: closePanel }),
    el('h2', { textContent: titles[kind] }), body)
  const onKey = (e) => { if (e.key === 'Escape') closePanel() }
  addEventListener('keydown', onKey)
  ctx.host.append(node)
  open = { node, onKey, returnTo }
  ;({ setup, rank, records })[kind](body, ctx)
  node.querySelector('input, textarea, select, button:not(.x)')?.focus()
}

function setup(body, ctx) {
  const s = ctx.getSettings()
  const num = (key, label, step, min, max) => {
    const input = el('input', { type: 'number', step, min, max, value: s[key] })
    input.addEventListener('change', () => {
      const next = sanitizeSettings({ ...ctx.getSettings(), [key]: Number(input.value) })
      input.value = next[key]; ctx.setSettings(next)
    })
    return el('label', {}, label, input)
  }
  const hold = el('input', { type: 'checkbox', checked: s.holdCheck, onchange: () => ctx.setSettings({ ...ctx.getSettings(), holdCheck: hold.checked }) })
  const shots = el('select', { onchange: () => ctx.setSettings(sanitizeSettings({ ...ctx.getSettings(), shots: Number(shots.value) })) },
    [5, 10, 15, 25].map((n) => el('option', { value: n, textContent: `${n}개`, selected: n === s.shots })))

  const summary = el('div', { class: 'note' })
  const showSummary = () => {
    const cl = classesOf(ctx.getRoster())
    summary.textContent = cl.length ? '들어 있는 반: ' + cl.map((g) => `${g.grade}학년 ${g.classes.join(', ')}반`).join(' / ') : '아직 넣은 명단이 없어요.'
  }
  showSummary()
  const area = el('textarea', { placeholder: '학년 반 번호 이름 [조]\n2 3 1 김서준 A\n2 3 2 이하은 A\n…\n엑셀이나 나이스 명렬표를 그대로 붙여 넣어도 돼요. 조를 안 쓰면 번호순으로 5명씩 나눠요.' })
  const out = el('div')
  let parsed = null
  const read = () => {
    parsed = parseRoster(area.value)
    const cl = classesOf(parsed.students)
    out.replaceChildren(
      el('p', { class: 'note', textContent: parsed.students.length ? cl.map((g) => g.classes.map((c) => {
        const list = parsed.students.filter((x) => x.grade === g.grade && x.cls === c)
        return `${g.grade}학년 ${c}반 ${list.length}명, ${[...new Set(list.map((x) => x.squad))].sort().join('·')}조`
      }).join(' / ')).join(' / ') : '읽은 학생이 없어요.' }),
      ...parsed.errors.slice(0, 8).map((t) => el('p', { class: 'err', textContent: t })),
      parsed.students.length ? el('button', { type: 'button', class: 'pbtn', textContent: '이 명단 저장', onclick: saveRoster }) : null)
  }
  // 같은 학년·반만 바꾸고 다른 반 명단은 그대로 둔다
  const saveRoster = () => {
    const keys = new Set(parsed.students.map((x) => `${x.grade}-${x.cls}`))
    const kept = ctx.getRoster().filter((x) => !keys.has(`${x.grade}-${x.cls}`))
    if (ctx.setRoster([...kept, ...parsed.students])) { ctx.toast('명단을 저장했어요'); area.value = ''; out.replaceChildren(); showSummary(); ctx.onChange() }
  }

  body.append(
    el('h3', { textContent: '화면과 거리' }),
    num('widthM', '화면 폭 (m)', 0.1, 0.5, 10),
    num('distanceM', '사대 거리 (m)', 0.5, 1, 20),
    el('p', { class: 'note', textContent: '교실 TV(폭 약 1.4m)는 3~4m, 체육관 프로젝터(폭 3~4m)는 5~8m가 알맞아요.' }),
    el('h3', { textContent: '경기' }),
    el('label', {}, '1인당 클레이', shots),
    num('pullDelay', '풀 신호 뒤 대기 (초)', 0.1, 0, 3),
    el('label', {}, '트랩하우스 위에서만 콜', hold),
    el('h3', { textContent: '반 명단' }),
    summary, area,
    el('button', { type: 'button', class: 'pbtn line', textContent: '명단 읽기', onclick: read }), out)
}

function rank(body, ctx) {
  const state = { by: 'class', since: 'week' }
  const list = el('div')
  const seg = (key, opts) => el('div', { class: 'seg' }, opts.map(([v, t]) => el('button', { type: 'button', textContent: t, 'aria-pressed': String(state[key] === v), onclick: (e) => {
    state[key] = v; e.target.parentNode.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.target))); draw()
  } })))
  const draw = () => {
    const grade = ctx.grade()
    if (!grade) return list.replaceChildren(el('p', { class: 'note', textContent: '첫 화면에서 학년을 먼저 고르세요.' }))
    const since = state.since === 'week' ? weekStart(Date.now()) : 0
    const recs = ctx.getRecords()
    const rows = state.by === 'class'
      ? classRanking(recs, { grade, since }).map((x) => el('li', {}, el('b', { textContent: x.rank }), el('span', { textContent: `${x.cls}반 (${x.n}명)` }), el('b', { textContent: `평균 ${x.avg}` })))
      : personRanking(recs, { grade, since }).slice(0, 20).map((x) => el('li', {}, el('b', { textContent: x.rank }), el('span', { textContent: `${x.cls}반 ${x.name}` }), el('b', { textContent: `${x.best}점` })))
    list.replaceChildren(el('p', { class: 'note', textContent: `${grade}학년, 스테이지 모드 최고 점수 기준` }), rows.length ? el('ol', {}, rows) : el('p', { class: 'note', textContent: '스테이지 모드로 쏘면 순위가 생겨요.' }))
  }
  body.append(seg('by', [['class', '반 순위'], ['person', '전체 순위']]), seg('since', [['week', '이번 주'], ['all', '전체']]), list)
  draw()
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  el('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const today = () => new Date().toISOString().slice(0, 10)

function records(body, ctx) {
  const recs = ctx.getRecords()
  const n = (m) => recs.filter((r) => r.mode === m).length
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true })
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = ''
    if (!f) return
    const b = fromBackup(await f.text())
    if (!b) return ctx.toast('클레이샷 백업 파일이 아니에요.')
    if (!confirm(`백업 파일의 명단 ${b.roster.length}명, 기록 ${b.records.length}건으로 지금 것을 바꿀까요? 지금 명단과 기록은 사라져요.`)) return
    if (ctx.setRoster(b.roster) && ctx.setRecords(b.records)) { ctx.setSettings(sanitizeSettings({ ...ctx.getSettings(), ...b.settings })); ctx.toast('백업을 불러왔어요'); ctx.onChange(); closePanel() }
  })
  body.append(
    el('p', { class: 'note', textContent: `기록 ${recs.length}건: 평가 ${n('eval')}, 스테이지 ${n('stage')}, 연습 ${n('practice')}, 영점사격 ${n('zero')}` }),
    el('p', { class: 'note', textContent: '기록은 이 컴퓨터에만 있어요. 평가가 끝나면 꼭 내려받으세요.' }),
    el('h3', { textContent: '엑셀(CSV)로 내려받기' }),
    el('button', { type: 'button', class: 'pbtn', textContent: '평가 기록', onclick: () => download(`클레이샷-평가-${today()}.csv`, toCsv(recs, 'eval'), 'text/csv;charset=utf-8') }),
    el('button', { type: 'button', class: 'pbtn line', textContent: '연습·스테이지·영점 기록', onclick: () => download(`클레이샷-연습-${today()}.csv`, toCsv(recs, 'other'), 'text/csv;charset=utf-8') }),
    el('h3', { textContent: '다른 컴퓨터로 옮기기' }),
    el('button', { type: 'button', class: 'pbtn line', textContent: '백업 파일 저장', onclick: () => download(`클레이샷-백업-${today()}.json`, toBackup({ roster: ctx.getRoster(), records: recs, settings: ctx.getSettings() }), 'application/json') }),
    el('button', { type: 'button', class: 'pbtn line', textContent: '백업 파일 불러오기', onclick: () => file.click() }), file)
}
