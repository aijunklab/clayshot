// 첫 화면 위 메뉴의 패널: 수업 설정, 순위, 기록과 평가지. 이름 같은 사용자 입력은 textContent로만 넣는다
import { sanitizeRoster, classesOf, studentsOf, parseClassLines, autoSquads, balancedSquads, skillsFromRecords } from './roster.mjs'
import { toCsv, toBackup, fromBackup, mergeRecords } from './records.mjs'
import { personRanking, classRanking, weekStart } from './ranking.mjs'
import { sanitizeSettings, COACH_ITEMS } from './settings.mjs'
import { growthOf, chartSvg, LEVEL_KO } from './growth.mjs'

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
  const node = el('aside', { class: 'panel' + (kind !== 'rank' ? ' wide' : ''), role: 'dialog', 'aria-label': titles[kind] },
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
    // 숫자 전용 칸은 한글 입력기를 영어로 바꿔 놓으니 글자 칸에 숫자와 점만 받는다
    const input = el('input', { type: 'text', autocomplete: 'off', value: s[key], 'aria-label': label })
    input.addEventListener('input', () => { input.value = input.value.replace(/[^\d.]/g, '') })
    input.addEventListener('change', () => {
      const next = sanitizeSettings({ ...ctx.getSettings(), [key]: Number(input.value) })
      input.value = next[key]; ctx.setSettings(next)
    })
    return el('label', {}, label, input)
  }
  const hold = el('input', { type: 'checkbox', checked: s.holdCheck, onchange: () => ctx.setSettings({ ...ctx.getSettings(), holdCheck: hold.checked }) })

  const roster = rosterEditor(ctx)
  body.append(
    el('h3', { textContent: '반 명단' }), roster,
    el('h3', { textContent: '화면과 거리' }),
    num('widthM', '화면 폭 (m)', 0.1, 0.5, 10),
    num('distanceM', '사대 거리 (m)', 0.5, 1, 20),
    el('p', { class: 'note', textContent: '교실 TV(폭 약 1.4m)는 3~4m, 체육관 프로젝터(폭 3~4m)는 5~8m가 알맞아요.' }),
    el('h3', { textContent: '경기' }),
    el('p', { class: 'note', textContent: '연습 클레이 수, 평가 라운드는 첫 화면 위 모드 메뉴에서 바로 골라요.' }),
    num('pullDelay', '풀 신호 뒤 대기 (초)', 0.1, 0, 3),
    el('label', {}, '트랩하우스 위에서만 콜', hold),
    el('h3', { textContent: '코치 체크 항목' }),
    el('p', { class: 'note', textContent: '다음 차례 학생이 지금 쏘는 친구를 보며 잘함/다시를 눌러요. 최대 3개, 비우면 빠져요. 모인 체크는 자세·절차 %로 기록돼요.' }),
    coachInputs(ctx))
}

function coachInputs(ctx) {
  const items = ctx.getSettings().coachItems
  const ins = [0, 1, 2].map((i) => el('input', { type: 'text', lang: 'ko', maxLength: 24, value: items[i] ?? '', placeholder: `항목 ${i + 1}`, 'aria-label': `코치 체크 항목 ${i + 1}`,
    onchange: () => ctx.setSettings(sanitizeSettings({ ...ctx.getSettings(), coachItems: ins.map((x) => x.value) })) }))
  const reset = el('button', { type: 'button', class: 'pbtn line', textContent: '기본 항목으로', onclick: () => { COACH_ITEMS.forEach((t, i) => (ins[i].value = t)); ctx.setSettings(sanitizeSettings({ ...ctx.getSettings(), coachItems: [...COACH_ITEMS] })) } })
  return el('div', { class: 'coachin' }, ins, reset)
}

// 반 하나씩 고치는 명단 칸: 위에 반 목록, 아래에 번호·이름·조 표. 엑셀에서 복사해 아무 이름 칸에 붙여 넣으면 줄이 채워진다
const SQ = 'ABCDEF', PER_COL = 10
function rosterEditor(ctx) {
  const box = el('div', { class: 'roster' })
  let ed = null   // { grade, cls, orig, rows }
  const keyOf = (g, c) => `${g}-${c}`
  // type=number나 inputmode=numeric 칸은 윈도우 크롬이 한글 입력기를 영어로 바꿔 놓아 이름 칸까지 영어가 된다.
  // 그래서 아무 표시 없는 글자 칸에 숫자만 받는다(숫자는 한글 상태에서도 그대로 쳐진다)
  const numIn = (props, max, onval) => { const x = el('input', { type: 'text', autocomplete: 'off', class: 'num', ...props }); x.addEventListener('input', () => { x.value = x.value.replace(/\D/g, '').slice(0, max > 9 ? 2 : 1); onval(Number(x.value) || null) }); return x }
  const openClass = (g, c) => {
    ed = g ? { grade: g, cls: c, orig: keyOf(g, c), rows: studentsOf(ctx.getRoster(), g, c).map(({ no, name, squad, skill }) => ({ no, name, squad, skill })) }
      : { grade: ed?.grade ?? classesOf(ctx.getRoster())[0]?.grade ?? 1, cls: null, orig: null, rows: [] }
    draw()
  }
  const filled = () => ed.rows.filter((r) => r.name.trim())
  const problems = () => {
    const out = [], seen = new Map()
    if (!(ed.grade >= 1 && ed.grade <= 6)) out.push('학년을 1~6 사이 숫자로 써 주세요.')
    if (!(ed.cls >= 1 && ed.cls <= 30)) out.push('반을 1~30 사이 숫자로 써 주세요.')
    for (const r of filled()) {
      if (!(Number.isInteger(r.no) && r.no >= 1 && r.no <= 99)) out.push(`${r.name}: 번호를 1~99로 써 주세요.`)
      else if (seen.has(r.no)) out.push(`${r.no}번이 두 명이에요 (${seen.get(r.no)}, ${r.name}).`)
      seen.set(r.no, r.name)
    }
    if (!filled().length) out.push('학생 이름을 한 명 이상 넣어 주세요.')
    return out
  }
  let kSel = null
  const splitNote = el('p', { class: 'note' })
  const meta = el('div', { class: 'rmeta' }), errs = el('div'), save = el('button', { type: 'button', class: 'pbtn' })
  const refresh = () => {
    const f = filled(), bySq = new Map()
    for (const r of f) bySq.set(r.squad || '?', (bySq.get(r.squad || '?') ?? 0) + 1)
    meta.replaceChildren(...[...bySq].sort().map(([s, n]) => el('span', { textContent: s === '?' ? `조 미정 ${n}` : `${s}조 ${n}` })))
    const pr = problems()
    // 아직 아무것도 안 썼을 땐 빨간 안내를 띄우지 않는다
    errs.replaceChildren(...(f.length ? pr : []).slice(0, 3).map((t) => el('p', { class: 'err', textContent: t })))
    if (kSel) {
      // 직접 고르기 전, 아직 조가 하나도 없으면 인원에 맞춰(5명 안팎) 개수를 따라간다
      if (!kSel.dataset.touched && !f.some((r) => r.squad)) kSel.value = String(Math.min(6, Math.max(1, Math.ceil(f.length / 5))))
      const k = Math.min(Number(kSel.value), Math.max(1, f.length)), base = Math.floor(f.length / k), extra = f.length % k
      splitNote.textContent = f.length ? `${f.length}명을 ${k}개 조로: ${[...SQ.slice(0, k)].map((s, q) => `${s}조 ${base + (q < extra ? 1 : 0)}명`).join(', ')}. 한 조는 한 번에 같이 사대에 서는 학생들이에요.` : '이름을 넣으면 조를 나눌 수 있어요.'
    }
    save.textContent = ed.cls ? `${ed.grade}학년 ${ed.cls}반 ${f.length}명 저장` : '저장'
    save.disabled = pr.length > 0
    for (const tr of box.querySelectorAll('.rrow:not(.th)')) {
      const r = ed.rows[tr.dataset.i]
      tr.classList.toggle('ghost', +tr.dataset.i === ed.rows.length - 1 && !r?.name.trim())
      tr.classList.toggle('dup', !!r?.name.trim() && f.filter((x) => x.no === r.no).length > 1)
    }
  }
  const pasteAt = (i, text) => {
    const got = parseClassLines(text)
    if (!got.length) return false
    ed.rows.splice(i, ed.rows.length - i, ...got)
    draw(); return true
  }
  // 맨 끝엔 늘 빈 줄 하나: 이름을 쓰면 그 아래 새 빈 줄이 생기고, 비워 둔 줄은 저장되지 않는다
  const blank = () => { const f = filled(); return { no: Math.max(0, ...ed.rows.map((x) => x.no || 0)) + 1, name: '', squad: f.at(-1)?.squad ?? '' } }
  const trail = () => { while (ed.rows.length && !ed.rows.at(-1).name.trim()) ed.rows.pop(); ed.rows.push(blank()) }
  const draw = () => {
    trail()
    const classes = classesOf(ctx.getRoster()).flatMap((g) => g.classes.map((c) => [g.grade, c]))
    const chips = !classes.length ? null : el('div', { class: 'rchips' },
      classes.map(([g, c]) => el('button', { type: 'button', 'aria-pressed': String(ed?.orig === keyOf(g, c)), onclick: () => openClass(g, c) },
        `${g}학년 ${c}반`, el('small', { textContent: `${studentsOf(ctx.getRoster(), g, c).length}명` }))),
      el('button', { type: 'button', class: 'add', 'aria-pressed': String(!!ed && !ed.orig), onclick: () => openClass(null) }, '+ 새 반'))
    if (!ed) return box.replaceChildren(...[chips, el('p', { class: 'note', textContent: '위에서 반을 고르거나 새 반을 만드세요.' })].filter(Boolean))
    // 드롭다운은 화살표 때문에 숫자가 치우쳐 보여서, 옆 '반' 칸과 같은 숫자 칸으로
    const gradeSel = numIn({ value: ed.grade ?? '', placeholder: '학년', 'aria-label': '학년' }, 6, (v) => { ed.grade = v; refresh() })
    const clsIn = numIn({ value: ed.cls ?? '', placeholder: '반', 'aria-label': '반' }, 30, (v) => { ed.cls = v; refresh() })
    const head = () => el('div', { class: 'rrow th' }, el('span', { textContent: '번호' }), el('span', { textContent: '이름' }), el('span', { textContent: '실력' }), el('span', { textContent: '조' }), el('span'))
    const tbl = el('div', { class: 'rtable' })
    const put = (r, i) => { if (i % PER_COL === 0) tbl.append(head()); tbl.append(makeRow(r, i)) }
    const nameAt = (i) => tbl.querySelectorAll('.rrow .nm')[i]
    const makeRow = (r, i) => {
      const no = numIn({ tabIndex: -1, value: r.no, 'aria-label': `${i + 1}번째 줄 번호` }, 99, (v) => { r.no = v; refresh() })
      const name = el('input', { type: 'text', class: 'nm', lang: 'ko', autocomplete: 'off', maxLength: 20, value: r.name, placeholder: '이름', 'aria-label': `${i + 1}번째 줄 이름`,
        oninput: () => {
          r.name = name.value
          if (r.name.trim() && i === ed.rows.length - 1) { const b = blank(); ed.rows.push(b); put(b, i + 1) }
          refresh()
        },
        onkeydown: (e) => { if (e.key === 'Enter' || (e.key === 'ArrowDown')) { e.preventDefault(); nameAt(i + 1)?.focus() } else if (e.key === 'ArrowUp') { e.preventDefault(); nameAt(i - 1)?.focus() } } })
      for (const x of [no, name]) x.addEventListener('paste', (e) => { const t = e.clipboardData.getData('text'); if (/[\n\t]/.test(t.trim()) && pasteAt(i, t)) e.preventDefault() })
      const sq = el('select', { tabIndex: -1, 'aria-label': `${i + 1}번째 줄 조`, onchange: () => { r.squad = sq.value; refresh() } },
        el('option', { value: '', textContent: '-' }), [...SQ].map((s) => el('option', { value: s, textContent: s, selected: s === r.squad })))
      // 실력은 선택: 비워 두면 조 나누기에서 '중'으로 친다
      const sk = el('select', { tabIndex: -1, 'aria-label': `${i + 1}번째 줄 실력`, onchange: () => { r.skill = sk.value || null; refresh() } },
        [['', '-'], ['H', '상'], ['M', '중'], ['L', '하']].map(([v, t]) => el('option', { value: v, textContent: t, selected: v === (r.skill ?? '') })))
      const del = el('button', { type: 'button', tabIndex: -1, class: 'rdel', textContent: '×', 'aria-label': `${r.name || i + 1 + '번째 줄'} 지우기`, onclick: () => { ed.rows.splice(i, 1); draw() } })
      const tr = el('div', { class: 'rrow' }, no, name, sk, sq, del); tr.dataset.i = i
      return tr
    }
    ed.rows.forEach(put)
    const f0 = filled(), have = new Set(f0.map((r) => r.squad).filter(Boolean)).size
    kSel = el('select', { 'aria-label': '조 개수', onchange: () => { kSel.dataset.touched = '1'; refresh() } }, [1, 2, 3, 4, 5, 6].map((k) => el('option', { value: k, textContent: k, selected: k === (have || Math.max(1, Math.ceil(f0.length / 5))) })))
    const split = (rand) => { const done = autoSquads(filled(), Number(kSel.value), rand); if (done.length) { ed.rows = done; draw() } }
    const splitSkill = () => {
      if (!filled().some((r) => r.skill)) return ctx.toast('실력 칸을 먼저 채우거나 [기록으로 실력 채우기]를 누르세요.')
      ed.rows = balancedSquads(filled(), Number(kSel.value)); draw()
    }
    const fillSkill = () => {
      const f = filled().map((r) => ({ ...r, id: `${ed.grade}-${ed.cls}-${r.no}` }))
      const out = skillsFromRecords(f, ctx.getRecords()), n = out.filter((r, i) => r.skill !== f[i].skill).length
      if (!n) return ctx.toast('바뀐 실력이 없어요. 연습·평가 기록이 있는 학생만 채워져요.')
      ed.rows = out.map(({ id, ...r }) => r); draw(); ctx.toast(`기록으로 ${n}명의 실력을 채웠어요. 고칠 수 있어요.`)
    }
    box.replaceChildren(...[chips,
      el('div', { class: 'rhead' }, el('label', { class: 'rcls' }, gradeSel, '학년', clsIn, '반'), meta),
      el('p', { class: 'note', textContent: '엑셀이나 나이스에서 번호와 이름을 복사해 아무 이름 칸에 붙여 넣으면 한 번에 들어가요. Enter를 누르면 다음 칸으로 가요.' }),
      tbl,
      el('div', { class: 'rsplit' }, el('span', { textContent: '조 나누기' }), kSel, el('span', { textContent: '개 조로' }),
        el('button', { type: 'button', class: 'pbtn line', textContent: '번호순으로', title: '1번부터 차례로 A조, B조…', onclick: () => split(null) }),
        el('button', { type: 'button', class: 'pbtn line', textContent: '랜덤으로', title: '섞어서 고르게', onclick: () => split(Math.random) }),
        el('button', { type: 'button', class: 'pbtn line', textContent: '실력 고르게', title: '조 안은 상·중·하가 섞이고, 조끼리는 실력이 비슷하게', onclick: splitSkill })),
      el('div', { class: 'rsplit' }, el('span', { textContent: '실력(선택)' }),
        el('button', { type: 'button', class: 'pbtn line', textContent: '기록으로 실력 채우기', title: '연습·평가 명중률로 반 안에서 위 1/3 상, 아래 1/3 하', onclick: fillSkill })),
      splitNote,
      errs,
      el('div', { class: 'rfoot' }, save, ed.orig ? el('button', { type: 'button', class: 'rremove', textContent: '이 반 지우기', onclick: removeClass }) : null)].filter(Boolean))
    refresh()
  }
  save.addEventListener('click', () => {
    if (problems().length) return
    const key = keyOf(ed.grade, ed.cls)
    if (key !== ed.orig && studentsOf(ctx.getRoster(), ed.grade, ed.cls).length && !confirm(`이미 있는 ${ed.grade}학년 ${ed.cls}반 명단을 이 명단으로 바꿀까요?`)) return
    // 조를 비워 둔 학생만 번호순 5명씩으로 채운다
    const f = filled(), auto = autoSquads(f, Number(kSel?.value) || undefined)
    const list = sanitizeRoster(f.map((r, i) => ({ grade: ed.grade, cls: ed.cls, no: r.no, name: r.name, squad: r.squad || auto[i].squad, skill: r.skill })))
    const kept = ctx.getRoster().filter((s) => keyOf(s.grade, s.cls) !== key && keyOf(s.grade, s.cls) !== ed.orig)
    if (!ctx.setRoster([...kept, ...list])) return
    ctx.toast(`${ed.grade}학년 ${ed.cls}반 ${list.length}명을 저장했어요`)
    openClass(ed.grade, ed.cls); ctx.onChange()
  })
  function removeClass() {
    const [g, c] = ed.orig.split('-').map(Number)
    if (!confirm(`${g}학년 ${c}반 명단을 지울까요? 이미 저장된 기록은 남아요.`)) return
    if (ctx.setRoster(ctx.getRoster().filter((s) => keyOf(s.grade, s.cls) !== ed.orig))) { ed = null; draw(); ctx.onChange() }
  }
  const first = classesOf(ctx.getRoster())[0]
  first ? openClass(first.grade, first.classes[0]) : openClass(null)
  return box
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

// 백업 파일 저장: 기록 패널과 첫 화면 알림이 같이 쓴다. 저장한 시각을 남겨 알림을 끈다
export function saveBackup(ctx) {
  download(`클레이샷-백업-${today()}.json`, toBackup({ roster: ctx.getRoster(), records: ctx.getRecords(), settings: ctx.getSettings() }), 'application/json')
  try { localStorage.setItem('clayshot-backup-at', String(Date.now())) } catch {}
  ctx.onChange()
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  el('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const today = () => new Date().toISOString().slice(0, 10)

function records(body, ctx) {
  const files = el('div'), kids = el('div')
  const tabs = el('div', { class: 'seg' }, [['files', '내려받기'], ['kids', '학생별 보기']].map(([v, t]) => el('button', { type: 'button', textContent: t, 'aria-pressed': String(v === 'files'), onclick: (e) => {
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.target)))
    files.hidden = v !== 'files'; kids.hidden = v !== 'kids'
  } })))
  kids.hidden = true
  body.append(tabs, files, kids)
  recordFiles(files, ctx)
  studentView(kids, ctx)
}

// 지금 고른 반 학생 한 명의 날짜별 명중률 그래프와 기록 표
function studentView(body, ctx) {
  const grade = ctx.grade(), cls = ctx.cls()
  const list = grade ? studentsOf(ctx.getRoster(), grade, cls) : []
  if (!list.length) return body.append(el('p', { class: 'note', textContent: '첫 화면에서 학년과 반을 먼저 고르세요.' }))
  const recs = ctx.getRecords(), view = el('div')
  const chips = el('div', { class: 'kids' }, list.map((s, i) => el('button', { type: 'button', textContent: `${s.no} ${s.name}`, 'aria-pressed': String(i === 0), onclick: (e) => {
    chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.target))); show(s)
  } })))
  const MODE = { practice: '연습', eval: '평가', stage: '스테이지', zero: '영점사격' }
  const md = (d) => d.replace('.', '월 ') + '일'
  function show(s) {
    const g = growthOf(recs, s.id)
    const mine = recs.filter((x) => x.sid === s.id).sort((x, y) => y.at - x.at).slice(0, 12)
    const chart = el('div')
    chart.innerHTML = chartSvg(g.days, 560, 230)   // 날짜·숫자·정해진 난이도 글자만 들어간다
    const box = (k, v, d) => el('div', {}, k, el('b', { textContent: v }), d)
    const last = g.days.at(-1), pose = recs.filter((x) => x.sid === s.id && x.pose != null).sort((a, b) => b.at - a.at)[0]
    view.replaceChildren(el('div', { class: 'stu' },
      el('div', {}, el('h3', {}, s.name, el('small', { textContent: `${s.grade}학년 ${s.cls}반 ${s.no}번, ${s.squad}조` })),
        g.days.length ? chart : el('p', { class: 'note', textContent: '연습·평가 기록이 생기면 그래프가 그려져요.' }),
        mine.length ? el('table', {}, el('thead', {}, el('tr', {}, ['날짜', '모드', '결과', '명중률'].map((t) => el('th', { textContent: t })))),
          el('tbody', {}, mine.map((x) => el('tr', {}, el('td', { textContent: `${new Date(x.at).getMonth() + 1}월 ${new Date(x.at).getDate()}일` }),
            el('td', { class: x.mode === 'eval' ? 'ev' : '', textContent: x.mode === 'practice' ? `연습 ${LEVEL_KO[x.level] ?? ''}` : MODE[x.mode] }),
            el('td', { textContent: x.mode === 'zero' ? (x.group === null ? '-' : `탄착군 ${x.group}cm`) : x.mode === 'stage' ? `${x.score}점` : `${x.hits} / ${x.clays}` }),
            el('td', { textContent: x.clays && x.mode !== 'stage' ? `${Math.round((100 * x.hits) / x.clays)}%` : '' }))))) : null),
      el('div', { class: 'sumbox' }, [last && box('최근 명중률', `${last.r}%`, md(last.d)), g.best && box('최고 명중률', `${g.best.r}%`, md(g.best.d)),
        g.evalLast && box('평가', `${g.evalLast.hits} / ${g.evalLast.clays}`, md(g.evalLast.d)), pose && box('자세·절차 (코치 체크)', `${pose.pose}%`, `${new Date(pose.at).getMonth() + 1}월 ${new Date(pose.at).getDate()}일`), g.stage && box('스테이지 최고', `${g.stage.s}점`, md(g.stage.d))].filter(Boolean))))
  }
  body.append(chips, view)
  show(list[0])
}

function recordFiles(body, ctx) {
  const recs = ctx.getRecords()
  const n = (m) => recs.filter((r) => r.mode === m).length
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true })
  let replace = false
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = ''
    if (!f) return
    const b = fromBackup(await f.text())
    if (!b) return ctx.toast('클레이샷 백업 파일이 아니에요.')
    if (replace) {
      if (!confirm(`백업 파일의 명단 ${b.roster.length}명, 기록 ${b.records.length}건으로 지금 것을 통째로 바꿀까요? 이 컴퓨터의 명단과 기록은 사라져요.`)) return
      if (ctx.setRoster(b.roster) && ctx.setRecords(b.records)) { ctx.setSettings(sanitizeSettings({ ...ctx.getSettings(), ...b.settings })); ctx.toast('백업으로 바꿨어요'); ctx.onChange(); closePanel() }
      return
    }
    // 합치기: 이 컴퓨터에 없는 학생과 기록만 더한다(같은 기록은 한 번만)
    const ids = new Set(ctx.getRoster().map((x) => x.id)), before = ctx.getRecords().length
    const merged = mergeRecords(ctx.getRecords(), b.records)
    if (ctx.setRoster([...ctx.getRoster(), ...b.roster.filter((x) => !ids.has(x.id))]) && ctx.setRecords(merged)) { ctx.toast(`합쳤어요. 기록 ${merged.length - before}건이 더해졌어요`); ctx.onChange(); closePanel() }
  })
  body.append(
    el('p', { class: 'note', textContent: `기록 ${recs.length}건: 평가 ${n('eval')}, 스테이지 ${n('stage')}, 연습 ${n('practice')}, 영점사격 ${n('zero')}` }),
    el('p', { class: 'note', textContent: '기록은 이 컴퓨터에만 있어요. 평가가 끝나면 꼭 내려받으세요.' }),
    el('h3', { textContent: '엑셀(CSV)로 내려받기' }),
    el('button', { type: 'button', class: 'pbtn', textContent: '평가 기록', onclick: () => download(`클레이샷-평가-${today()}.csv`, toCsv(recs, 'eval'), 'text/csv;charset=utf-8') }),
    el('button', { type: 'button', class: 'pbtn line', textContent: '연습·스테이지·영점 기록', onclick: () => download(`클레이샷-연습-${today()}.csv`, toCsv(recs, 'other'), 'text/csv;charset=utf-8') }),
    el('h3', { textContent: '다른 컴퓨터로 옮기기' }),
    el('p', { class: 'note', textContent: '다른 컴퓨터에서 쏜 기록도 [합치기]로 이어 붙이면 성장 그래프가 이어져요.' }),
    el('button', { type: 'button', class: 'pbtn line', textContent: '백업 파일 저장', onclick: () => saveBackup(ctx) }),
    el('button', { type: 'button', class: 'pbtn line', textContent: '백업 파일 합치기', onclick: () => { replace = false; file.click() } }),
    el('button', { type: 'button', class: 'pbtn line', textContent: '백업으로 통째로 바꾸기', onclick: () => { replace = true; file.click() } }), file)
}
