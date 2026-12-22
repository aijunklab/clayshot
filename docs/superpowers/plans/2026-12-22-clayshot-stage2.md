# 클레이샷 2단계 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 시험판(한 명이 쏘는 화면)을 한 반 수업을 통째로 돌리는 도구로 만든다: 첫 화면 → 학년·반 입장 → 반 전원 접속 → 조별 교대 사격, 모드 4개, 기록·순위.

**Architecture:** 빌드 없는 ES 모듈 그대로. 규칙(명단, 기록, 순위, 모드, 수업 진행)은 DOM 없는 순수 모듈로 `src/`에 두고 `node --test`로 검증한다. `host.mjs`는 이 모듈들을 화면·연결에 잇는 접착 코드만 가진다. 연결(`link.mjs`의 hostLink)은 이미 여러 핸드폰을 받으므로 메시지 종류만 늘린다. 저장은 큰 화면 PC의 localStorage.

**Tech Stack:** 순수 HTML/CSS/JS(ES modules), Canvas 2D, WebRTC + Firebase RTDB(시그널·중계), node:test.

**Spec:** `docs/superpowers/specs/2026-12-22-clayshot-stage2-design.md` (2단계), `docs/superpowers/specs/2026-12-22-clayshot-design.md` (1단계, 바꾼다고 적지 않은 것은 그대로). 시안: `.superpowers/brainstorm/mock2/proto.html` (`?v=d`가 확정안), `reticles.html`.

## Global Constraints

- 빌드 도구·프레임워크·새 의존성 없음. 기존 CDN 의존성(qrcode-generator, Firebase)만.
- 테스트: `node --test "tests/*.test.mjs"` (현재 98개 통과). 새 로직은 테스트 먼저.
- 사용자 입력(명단 이름 등)은 DOM에 `textContent`로만 넣는다. `innerHTML`에 이름을 넣지 않는다.
- localStorage와 가져오기 파일, 핸드폰 메시지는 신뢰 경계: 각 모듈의 `sanitize*`를 거친 뒤에만 쓴다.
- 용어: "사로" 금지, **"사대"** (사대 입장, 1번 사대). 화면 글은 한국어, 짧은 평서문.
- 강조색은 클레이 주황 `#F26A1B` 하나. 큰 화면 가운데 큰 주황 글씨 안내 금지.
- 교사 핸드폰은 쓰지 않는다. 로그인·비밀번호 없음.
- 학생 이름은 Firebase에 영구 저장하지 않는다 (중계 경로로만 지나가고 방 정리 때 지움). 기록·명단·순위는 큰 화면 PC localStorage.
- 저장 키: `clayshot-settings-v2`(기존, 필드 추가), `clayshot-roster-v1`, `clayshot-records-v1`.
- Firebase 규칙: 중계 메시지의 `t`는 8자 미만. 새 메시지 이름은 모두 7자 이하로 짓는다 → 규칙 수정 없음.

## Review Focus

1. **이름 가로채기·중복 선택**: 두 핸드폰이 같은 학생을 고르면 먼저 고른 쪽만 인정, 같은 핸드폰(peerId)이 다시 고르면 허용. → Task 6 테스트.
2. **다른 반 학생 id를 보낸 pick**: 지금 수업 반 명단에 없는 sid는 거절. → Task 6 테스트.
3. **조 넘기는 중 연결 끊김/재접속**: 같은 peerId로 다시 붙으면 고른 이름과 조 상태가 유지되고, 차례면 영점부터. → Task 6 `rejoin` 테스트.
4. **깨진 localStorage·가져오기 파일**: 명단·기록이 깨져 있어도 첫 화면이 뜨고 빈 값으로 시작. → Task 1, 2 테스트.
5. **영점 대기 중 사격 시작**: 앉은 학생 중 하나라도 영점 중이면 시작 불가, 빈 사대는 무관, 앉은 사람이 0명이면 불가. → Task 6 `canStart` 테스트.

---

## File Structure

| 파일 | 할 일 |
|---|---|
| `src/roster.mjs` (새) | 명단 붙여넣기 파싱, sanitize, 학년·반 목록 |
| `src/records.mjs` (새) | 경기 기록 sanitize·추가, CSV(BOM), 백업 내보내기/가져오기 |
| `src/ranking.mjs` (새) | 개인 순위(스테이지 최고점), 반 순위(평균), 기간 필터 |
| `src/modes.mjs` (새) | 모드 정의, 스테이지 단계 값·점수, 평가 방향 순서 |
| `src/session.mjs` (새) | 수업 진행 상태: 입장·이름 선택·조·사대·영점 줄·차례·조 넘기기 |
| `src/settings.mjs` | `mode`, `shots`, `lastClass` 추가, `LEVELS.eval` |
| `src/protocol.mjs` | 메시지 `roster` `pick` `seat` 추가, phase `pick` `wait` |
| `src/phone-view.mjs` | 화면 `pick` `wait` `turn` |
| `src/range.mjs` | 조준 표시를 원+눈금 4개+점(원 = 산탄 범위)으로 |
| `phone.html`, `phone.mjs` | 이름 고르기 목록, 대기 화면, 차례 진동 |
| `host.html`, `host.mjs` | 첫 화면·입장·사격 화면 전체, 수업 진행 접착 |
| `src/host-panels.mjs` (새) | 수업 설정·순위·기록과 평가지 패널 DOM |
| `assets/` | `clay-hero.png`, `gun.png`(=mock2/gun3.png), `home-l.jpg`, `home-r.jpg` |

---

### Task 1: 명단 (`src/roster.mjs`)

**Files:** Create `src/roster.mjs`, Test `tests/roster.test.mjs`

**Interfaces:**
- Produces:
  - `type Student = { id: string, grade: number, cls: number, no: number, name: string, squad: string }` — `id = \`${grade}-${cls}-${no}\``, squad는 `'A'..'F'`
  - `parseRoster(text: string): { students: Student[], errors: string[] }` — 줄마다 탭/쉼표/공백 구분 `학년 반 번호 이름 [조]`. 조가 없으면 반 안에서 번호순 5명씩 A,B,C… 자동. 첫 줄이 머리말("학년")이면 건너뜀. 잘못된 줄은 `errors`에 `"3번째 줄: …"`로.
  - `sanitizeRoster(raw: unknown): Student[]` — 배열 아님·필드 오류 항목 버림, 이름 1~20자 trim, grade 1~6, cls 1~30, no 1~99, id 중복이면 뒤의 것 버림
  - `classesOf(students): { grade: number, classes: number[] }[]` — 학년 오름차순, 반 오름차순
  - `studentsOf(students, grade, cls): Student[]` — 번호순
  - `squadsOf(list: Student[]): string[]` — 등장한 조 이름 정렬

- [ ] **Step 1: 실패하는 테스트**

```js
test('붙여넣은 명단을 학생으로 바꾸고 조가 없으면 5명씩 나눈다', () => {
  const text = '학년\t반\t번호\t이름\n2\t3\t1\t김서준\n' + [2,3,4,5,6,7].map((n) => `2\t3\t${n}\t학생${n}`).join('\n')
  const { students, errors } = parseRoster(text)
  assert.equal(errors.length, 0)
  assert.equal(students.length, 7)
  assert.deepEqual(students[0], { id: '2-3-1', grade: 2, cls: 3, no: 1, name: '김서준', squad: 'A' })
  assert.equal(students[5].squad, 'B')
})
test('잘못된 줄은 알려 주고 나머지는 쓴다', () => {
  const { students, errors } = parseRoster('2,3,1,김서준\n2,x,2,이하은\n2,3,3,박지호,C')
  assert.equal(students.length, 2); assert.equal(students[1].squad, 'C')
  assert.match(errors[0], /^2번째 줄/)
})
test('깨진 저장값은 빈 명단', () => { assert.deepEqual(sanitizeRoster('x'), []); assert.deepEqual(sanitizeRoster([{ id: 1 }]), []) })
test('학년별 반 목록', () => {
  const { students } = parseRoster('2 3 1 가\n2 1 1 나\n1 5 1 다')
  assert.deepEqual(classesOf(students), [{ grade: 1, classes: [5] }, { grade: 2, classes: [1, 3] }])
})
```

- [ ] **Step 2:** `node --test tests/roster.test.mjs` → FAIL (모듈 없음)
- [ ] **Step 3:** 구현
- [ ] **Step 4:** `node --test "tests/*.test.mjs"` → 전부 PASS
- [ ] **Step 5:** `git commit -m "feat: 반 명단 붙여넣기와 검증"`

---

### Task 2: 기록 (`src/records.mjs`)

**Files:** Create `src/records.mjs`, Test `tests/records.test.mjs`

**Interfaces:**
- Produces:
  - `type Rec = { at: number, sid: string, grade, cls, no, name, squad, mode: 'zero'|'practice'|'stage'|'eval', level: string, clays: number, hits: number, first: number, score: number, group: number|null }` — first = 1발째 명중 수, score = 스테이지 점수(아니면 hits), group = 영점 탄착군 cm(영점 모드만)
  - `sanitizeRecords(raw): Rec[]`
  - `addRecords(list: Rec[], recs: Rec[]): Rec[]` — 새 배열, 오래된 것부터, 최대 20000개(넘으면 가장 오래된 것 버림)
  - `toCsv(list: Rec[], mode: 'eval'|'other'): string` — `'\uFEFF'` 시작, 머리말 `날짜,학년,반,번호,이름,조,모드,난이도,클레이,명중,1발째명중,점수,탄착군cm`, 날짜 `YYYY-MM-DD HH:mm`(로컬), `eval`은 평가만, `other`는 나머지. 쉼표·따옴표가 든 이름은 `"…"` 이스케이프
  - `toBackup({ roster, records, settings }): string` (JSON, `{ app: 'clayshot', v: 1, … }`)
  - `fromBackup(text): { roster: Student[], records: Rec[], settings } | null` — app/v가 다르거나 JSON이 깨지면 null, 안쪽은 각 sanitize 통과

- [ ] **Step 1: 실패하는 테스트**

```js
const r = (o) => ({ at: Date.parse('2026-12-22T10:05:00'), sid: '2-3-1', grade: 2, cls: 3, no: 1, name: '김서준', squad: 'A', mode: 'practice', level: 'normal', clays: 10, hits: 7, first: 5, score: 7, group: null, ...o })
test('CSV는 BOM과 머리말, 평가는 따로', () => {
  const list = [r(), r({ mode: 'eval', hits: 9 })]
  const ev = toCsv(list, 'eval'), other = toCsv(list, 'other')
  assert.ok(ev.startsWith('\uFEFF날짜,학년,반,번호,이름,조,모드,난이도,클레이,명중,1발째명중,점수,탄착군cm'))
  assert.equal(ev.trim().split('\n').length, 2); assert.match(ev, /,평가,/); assert.match(other, /2026-12-22 10:05,2,3,1,김서준,A,연습,보통,10,7,5,7,$/m)
})
test('이름의 쉼표와 따옴표를 이스케이프', () => assert.match(toCsv([r({ name: '김"서,준' })], 'other'), /"김""서,준"/))
test('백업 왕복, 깨진 파일은 null', () => {
  const b = toBackup({ roster: [], records: [r()], settings: {} })
  assert.equal(fromBackup(b).records.length, 1); assert.equal(fromBackup('{'), null); assert.equal(fromBackup('{"app":"x"}'), null)
})
test('깨진 기록 항목은 버린다', () => assert.equal(sanitizeRecords([r(), { mode: 'x' }, 3]).length, 1))
```

- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** 전체 PASS → **Step 5:** `git commit -m "feat: 경기 기록, CSV와 백업"`

---

### Task 3: 순위 (`src/ranking.mjs`)

**Files:** Create `src/ranking.mjs`, Test `tests/ranking.test.mjs`

**Interfaces:**
- Consumes: `Rec` (Task 2)
- Produces:
  - `weekStart(now: number): number` — 그 주 월요일 0시(로컬)
  - `personRanking(records, { grade, since = 0 }): { sid, name, cls, best, rank }[]` — mode `'stage'`만, 학생별 최고 score, 내림차순, 동점은 같은 순위(1,1,3), 같은 학년만
  - `classRanking(records, { grade, since = 0 }): { cls, avg, n, rank }[]` — 학생별 최고점의 반 평균(소수 1자리), 내림차순

- [ ] **Step 1: 실패하는 테스트**

```js
test('개인 순위는 스테이지 최고점, 동점은 같은 순위', () => {
  const recs = [st('2-3-1', 3, 12), st('2-3-1', 3, 20), st('2-1-4', 1, 20), st('2-1-5', 1, 9), { ...st('2-1-6', 1, 99), mode: 'practice' }]
  assert.deepEqual(personRanking(recs, { grade: 2 }).map((x) => [x.sid, x.best, x.rank]), [['2-1-4', 20, 1], ['2-3-1', 20, 1], ['2-1-5', 9, 3]])
})
test('반 순위는 학생 최고점의 평균', () => assert.deepEqual(classRanking(recs, { grade: 2 }).map((x) => [x.cls, x.avg]), [[3, 20], [1, 14.5]]))
test('이번 주만', () => assert.equal(personRanking([st('2-3-1', 3, 5, weekStart(NOW) - 1)], { grade: 2, since: weekStart(NOW) }).length, 0))
```
(`st(sid, cls, score, at = NOW)`은 테스트 파일 안의 Rec 생성 도우미. 동점 정렬은 sid 오름차순.)

- [ ] Steps 2–5 위와 같음. 커밋 `feat: 반 순위와 전체 순위`

---

### Task 4: 모드 (`src/modes.mjs`, `src/settings.mjs`)

**Files:** Create `src/modes.mjs`, Modify `src/settings.mjs`, Test `tests/modes.test.mjs`, `tests/settings.test.mjs`

**Interfaces:**
- Produces (settings.mjs):
  - `LEVELS.eval = { label: '평가', speed: 30, patternScale: 1.1, lead: false, hitBox: 0.15 }` (보통과 어려움 사이 — 설계 5절 제안값)
  - `DEFAULT_SETTINGS`에 `mode: 'practice'`, `shots: 10`, `lastClass: null` 추가. `zeroOnly` 필드 삭제(모드 `'zero'`가 대신함). sanitize: mode ∈ `MODES` 키, shots ∈ {5,10,15,25}, lastClass는 `{grade, cls}` 정수 또는 null
- Produces (modes.mjs):
  - `MODES = { zero: '영점사격', practice: '연습', stage: '스테이지', eval: '평가' }`
  - `modeLabel(settings): string` — `'연습 보통'`, `'스테이지'`, `'평가'`, `'영점사격'`
  - `STAGE = { clays: 5, pass: 3, max: 10 }`
  - `stageParams(n: number): { speed, patternScale, lead, hitBox }` — n=1은 LEVELS.easy 값, n이 오를 때마다 speed +1.2(최대 35), patternScale ×0.93(최소 0.9), hitBox −0.12(최소 0), n≥6부터 lead true
  - `createStageRun(): { shot(hit: boolean, first: boolean): { stage, score, done, cleared } , state() }` — 명중 1점 + 1발째 명중 +1. 스테이지마다 5개, 3개 이상 맞히면 다음 단계, 못 넘으면 done, 10단계 넘기면 done
  - `evalDirections(n: number, rand): ('left'|'center'|'right')[]` — center = round(n×0.4), 나머지를 left·right에 반씩(홀수면 left가 하나 더), 섞음(Fisher–Yates, rand 주입)

- [ ] **Step 1: 실패하는 테스트**

```js
test('평가 방향은 모두 같은 비율', () => {
  const d = evalDirections(10, mulberry(1))
  assert.deepEqual(count(d), { center: 4, left: 3, right: 3 })
  assert.notDeepEqual(d, evalDirections(10, mulberry(2)))
})
test('스테이지: 5개 중 3개 맞히면 다음 단계, 1발째 명중은 보너스', () => {
  const run = createStageRun()
  ;[true, true, true, false, false].forEach((h, i) => run.shot(h, i === 0))
  assert.deepEqual(run.state(), { stage: 2, score: 4, done: false })
  ;[false, false, false, true, true].forEach((h) => run.shot(h, false))
  assert.equal(run.state().done, true)
})
test('단계가 오를수록 어려워진다', () => { assert.ok(stageParams(5).speed > stageParams(1).speed); assert.equal(stageParams(6).lead, true) })
test('설정: 모르는 모드와 발수는 기본값', () => { const s = sanitizeSettings({ mode: 'x', shots: 7 }); assert.equal(s.mode, 'practice'); assert.equal(s.shots, 10) })
```
(`mulberry`, `count`는 테스트 파일 도우미.) 기존 settings 테스트 중 `zeroOnly`를 쓰는 것은 `mode: 'zero'`로 바꾼다.

- [ ] Steps 2–5. 커밋 `feat: 모드 4개, 스테이지 점수, 평가 방향 비율`

---

### Task 5: 메시지와 핸드폰 화면 글 (`src/protocol.mjs`, `src/phone-view.mjs`)

**Files:** Modify both, Test `tests/protocol.test.mjs`, `tests/phone-view.test.mjs`

**Interfaces:**
- Produces (protocol):
  - 큰 화면→폰 `roster`: `{ t, cls: string, list: { id: string, label: string, taken: boolean }[] }` — label = `"1번 김서준"`, list 최대 60, label 30자 이하
  - 폰→큰 화면 `pick`: `{ t, id: string }` (id 12자 이하)
  - 큰 화면→폰 `seat`: `{ t, name: string, squad: string, pad: number|null, turn: boolean, note: string }` — pad 1..6 또는 null(대기), note 40자 이하("다음 차례", "B조 다음" 등)
  - PHASES에 `'pick'`, `'wait'` 추가 (`'wait'`은 이미 있음)
- Produces (phone-view): `phoneView({ phase, seat, … })`
  - `'pick'` → `{ title: '내 이름 고르기', body: '이 반 명단이에요. 내 번호와 이름을 누르세요.' }`
  - `'wait'` → `{ title: \`${seat.squad}조 대기 중\`, body: seat.note || '차례가 오면 진동이 울려요. 화면을 꺼 두어도 돼요.' }`
  - `'turn'` → `{ title: \`${seat.pad}번 사대로 가세요\`, body: '사대에 서서 영점을 짧게 다시 맞춰요.', button: '사대에 섰어요' }`

- [ ] **Step 1: 테스트**: `roster` 61명은 거절, label 31자 거절, `pick` id 13자 거절, `seat` pad 7 거절, 정상 값 통과. phoneView `'wait'`·`'turn'` 제목.
- [ ] Steps 2–5. 커밋 `feat: 이름 고르기·대기·차례 메시지`

---

### Task 6: 수업 진행 (`src/session.mjs`)

**Files:** Create `src/session.mjs`, Test `tests/session.test.mjs`

**Interfaces:**
- Consumes: `Student` (Task 1)
- Produces: `createSession({ students: Student[], stations = 5 })` →
  - `pick(peerId, sid): { ok: true, student } | { ok: false, why: 'unknown'|'taken' }` — 이 반 명단에 없으면 unknown, 다른 peerId가 이미 고른 학생이면 taken, 같은 peerId는 허용(이전 선택은 풀림)
  - `unpick(sid)` — 교사가 발판에서 뺌
  - `studentOf(peerId): Student|null`, `peerOf(sid): string|null`
  - `squads(): string[]`, `current(): string` (처음은 첫 조), `next(): string` — 다음 조로(마지막 다음은 첫 조), `nextLabel(): string`
  - `pads(): { pad: number, sid: string|null, name: string, status: 'empty'|'zeroing'|'ready'|'done' }[]` — 현재 조 학생을 번호순으로 1번 사대부터, 최대 stations(조원이 더 많으면 stations까지만 사대, 나머지는 `pads()` 뒤에 pad 번호 이어서 — 1단계 "6번째는 1번 뒤 대기"를 차례 순서로만 반영), 접속 안 한 학생은 `empty`
  - `setZeroing(sid, bool)`, `setDone(sid)`
  - `canStart(): boolean` — `zeroing`이 하나도 없고 `ready`가 1명 이상
  - `joinedCount(): number`, `total(): number`
  - `turnOrder(): string[]` — ready인 현재 조 학생 sid를 사대 순서로
  - `rejoin(peerId)`: 같은 peerId가 다시 접속해도 선택 유지(상태 변화 없음 — `studentOf`가 그대로 돌려주는지로 검증)

- [ ] **Step 1: 실패하는 테스트** (Review Focus 1, 2, 3, 5)

```js
test('먼저 고른 쪽만, 같은 폰은 다시 골라도 된다', () => {
  const s = createSession({ students })
  assert.equal(s.pick('p1', '2-3-1').ok, true)
  assert.deepEqual(s.pick('p2', '2-3-1'), { ok: false, why: 'taken' })
  assert.equal(s.pick('p1', '2-3-2').ok, true); assert.equal(s.peerOf('2-3-1'), null)
})
test('다른 반 학생은 거절', () => assert.deepEqual(createSession({ students }).pick('p1', '2-4-1'), { ok: false, why: 'unknown' }))
test('고른 직후는 영점 중, 영점 중이 있으면 시작 불가, 빈 사대는 무관', () => {
  const s = createSession({ students })   // A조 5명
  assert.equal(s.canStart(), false)
  s.pick('p1', '2-3-1'); s.pick('p2', '2-3-2')
  assert.deepEqual(s.pads().map((p) => p.status), ['zeroing', 'zeroing', 'empty', 'empty', 'empty'])
  s.setZeroing('2-3-1', false); assert.equal(s.canStart(), false)
  s.setZeroing('2-3-2', false); assert.equal(s.canStart(), true)
})
test('조 넘기기는 A→B→C→A', () => { const s = createSession({ students: fifteen }); s.next(); s.next(); assert.equal(s.next(), 'A') })
test('재접속해도 고른 이름 유지', () => { const s = createSession({ students }); s.pick('p1', '2-3-1'); s.rejoin('p1'); assert.equal(s.studentOf('p1').id, '2-3-1') })
```
상태 정의: 현재 조 학생이 pick하면 `zeroing`, `setZeroing(sid, false)`면 `ready`, 대기 조 학생은 사대에 없다. `next()` 하면 새 조 학생은 접속해 있어도 `zeroing`부터(사대에서 영점을 다시 맞춘다).

- [ ] Steps 2–5. 커밋 `feat: 수업 진행 상태(입장, 조, 사대, 영점 대기)`

---

### Task 7: 조준 표시 (`src/range.mjs`)

**Files:** Modify `src/range.mjs`, Test `tests/range.test.mjs`

**Interfaces:**
- Produces: `range.reticleRadius(): number` — 화면 px. 25m 거리 기준 산탄 원 `f × 0.0125 × 25 × patternScale / 25`의 화면 반지름, 최소 28px
- 그리기(`draw` 안 조준점 부분을 교체): 흰 원(반지름 = reticleRadius) + 바깥 눈금 4개(원 밖 0.4R~0.75R 길이) + 가운데 점(반지름 6px). 모든 흰 선 아래에 검은 반투명(0.5) 두꺼운 선을 먼저 그린다. 선 굵기: 흰 5px, 검은 10px (1920 캔버스 기준). 영점사격 중에는 지금처럼 숨긴다.

- [ ] **Step 1: 테스트**: `setOptions({ patternScale: 1.8 })`일 때 `reticleRadius()`가 `patternScale: 1`보다 크다, 최소 28.
- [ ] Steps 2–5. 시각 확인은 Task 12에서. 커밋 `feat: 조준 표시를 원·눈금·점으로`

---

### Task 8: 핸드폰 (`phone.html`, `phone.mjs`)

**Files:** Modify both

**Interfaces:**
- Consumes: Task 5 메시지와 phoneView 화면
- 흐름: 접속 → 큰 화면이 `roster` 보냄 → `'pick'` 화면에 이름 버튼 목록(taken은 비활성, 회색) → 누르면 `pick` 전송 → `seat` 수신:
  - `seat.turn === false` → `'wait'` (center 없음 → aim을 보내지 않는다)
  - `seat.turn === true` 이고 지금 `'wait'`·`'pick'`이면 `navigator.vibrate?.([200, 100, 200])` 후 `'turn'`; 버튼 누르면 센서 켜기(처음이면 perm 흐름) → `'calib'`
  - 다시 `roster`가 오면(교사가 발판에서 뺌) `'pick'`으로
- 이름 버튼은 `textContent`로. 목록은 세로 스크롤, 버튼 높이 56px 이상.
- 센서 권한(아이폰)은 사용자 터치가 필요하다 → 첫 터치인 이름 고르기 때 `turnOnSensor()`를 함께 부른다.

- [ ] **Step 1:** 구현
- [ ] **Step 2:** `node --test "tests/*.test.mjs"` PASS (회귀)
- [ ] **Step 3:** 커밋 `feat: 핸드폰 이름 고르기와 대기 화면`

---

### Task 9: 첫 화면과 사대 입장 (`host.html`, `host.mjs`)

**Files:** Modify `host.html`, `host.mjs`; Create assets (`assets/clay-hero.png` ← mock2/clay-hero.png, `assets/gun.png` ← mock2/gun3.png, `assets/home-l.jpg` ← 제작과정/07-host-aimed.png, `assets/home-r.jpg` ← 제작과정/04-host-flying.png)

**Interfaces:**
- Consumes: Task 1 `classesOf`, `studentsOf`; Task 4 `modeLabel`, `MODES`; Task 6 `createSession`
- 화면 3상태를 `.stage[data-s]` = `home` | `lobby` | `game`로. 시안 `proto.html`(`?v=d`)의 마크업·CSS·전환 애니메이션을 그대로 옮긴다(시안 전용 코드: `?v=` 분기, 자동으로 이름 채우기 데모, `#lobby/#game` 해시 자동 열기는 옮기지 않음).
  - 첫 화면: 로고, 메뉴(모드[지금 모드] / 순위 / 기록과 평가지 / 수업 설정), "클레이샷", 클레이, 가로 핸드폰 2대, 아래 `[n학년 ▾] 1반 2반 …` + "사대 입장". 학년 칸은 명단에 학년이 하나뿐이면 숨김. 명단이 비어 있으면 반 줄 대신 "수업 설정에서 반 명단을 먼저 넣어 주세요" + 수업 설정 열기 버튼.
  - 반을 고르면 `settings.lastClass` 저장. 다음에 열 때 미리 선택.
  - 사대 입장: 그때 방 코드·QR을 만들고 연결 시작(지금은 페이지를 열 때 만든다 → 입장 시점으로 옮김). 큐알 판 문구 "핸드폰으로 QR을 찍고 내 이름을 고르세요", 방 번호, "{n}반, {modeLabel}으로 쏩니다." 오른쪽 아래 "{n}반 {total}명 중 {joined}명 들어왔어요 / 지금 {조}조 / [다음: {조}조] / [사격 시작]". `canStart()`가 false면 사격 시작 비활성 + 옆에 "{이름} 영점 맞추는 중".
  - 발판을 누르면 "{이름}을(를) 사대에서 뺄까요?" 확인 → `unpick` + 그 폰에 `roster` 다시 보냄.
  - "처음으로": 연결을 닫고(`link.close()`) 첫 화면.
  - 전체 화면 요청과 소리 잠금 해제는 "사대 입장" 클릭 때.
- 기존 로비(`#lobby` 설정 표, `#start`), 디버그 계측(`#meter`)은 `?local`에서만 보이게 둔다.

- [ ] **Step 1:** 구현
- [ ] **Step 2:** 회귀 테스트 PASS
- [ ] **Step 3:** 브라우저 확인: `http://127.0.0.1:8765/host.html?local` 첫 화면 → 반 선택 → 사대 입장 전환이 시안과 같게 보이는지 스크린샷(`제작과정/25-build-home.png`, `26-build-lobby.png`)
- [ ] **Step 4:** 커밋 `feat: 첫 화면과 사대 입장 화면`

---

### Task 10: 사격 진행 (`host.mjs`)

**Files:** Modify `host.mjs`, `host.html`

**Interfaces:**
- Consumes: Task 2 `addRecords`, Task 4 `stageParams`/`createStageRun`/`evalDirections`/`LEVELS`, Task 5 메시지, Task 6 세션, Task 7 조준 표시
- 연결 이벤트:
  - `onPeer(id)` → 세션에 그 peer가 고른 학생이 있으면(`rejoin`) `seat` 다시 보냄, 없으면 `roster` 보냄(현재 반, taken 표시).
  - `pick` → `session.pick` → 성공이면 그 폰에 `seat`, 모든 폰에 갱신된 `roster`는 보내지 않는다(이름 고르는 폰만; taken은 고르는 순간 서버에서 다시 검사하므로 충분). 실패(taken)면 그 폰에 `roster` 다시.
  - 현재 조 학생이 고르면 `seat.turn = true`, 대기 조는 `turn = false, note = '{조}조 다음'` 등.
- **영점 줄**: 큰 화면은 한 번에 한 명만 영점사격을 그린다. 현재 조에서 calib를 보낸 순서대로 줄을 세워 한 명씩 `startZero` → 끝나면 다음. 줄에서 기다리는 폰에는 `state: 'wait'`. 영점 결과(`zeroFit`)는 sid별로 보관해 그 학생 aim에 적용.
- **교대 사격**: "사격 시작" 후 `turnOrder()` 순서로 한 명씩: 차례인 폰에만 `state:'aim'`, 나머지 앉은 폰에는 `state:'wait'`. 차례인 학생의 aim만 조준 표시를 움직인다. 클레이 하나(최대 2발)가 끝나면 다음 사람. 각자 `settings.shots`개를 쏘면 `setDone`. 모두 done이면 조 결과(이름별 명중/클레이)를 기록 띠에 2.5초 보여 주고 기록 저장 → 대기 상태(다음 조 버튼 강조).
- **모드별**:
  - `zero`: 영점사격만 반복(지금의 zeroOnly 동작). 기록 = 학생별 최고 탄착군(`group`), clays 0.
  - `practice`: `withLevel(settings, settings.level)`. 빗나감 거리 표시는 기록 띠 오른쪽 작은 글씨로만.
  - `stage`: 학생마다 `createStageRun()`. 그 학생 차례에 `range.setOptions(stageParams(run.stage))`. done이면 그 학생 `setDone`. 기록 score = run 점수. 기록 띠 오른쪽에 "{n}단계 {점수}점".
  - `eval`: `LEVELS.eval` 고정, 학생마다 `evalDirections(settings.shots, Math.random)` 순서로 방향. 빗나감 거리 표시 없음. 차례 중 그 학생 폰이 다시 calib를 보내면(재접속) 날던 클레이는 무효로 하고 같은 방향을 다음 차례에 다시 던진다.
- **판정 표시(가운데 큰 주황 글씨 삭제)**: `callout`을 기록 띠 바로 위 가운데 작은 알약(흰 바탕, 검은 글씨, 높이 44px)으로 바꾼다. 명중은 앞에 주황 점, 스모크볼은 "스모크볼". "풀!"도 같은 알약. 차례 안내 "2번 사대 차례"는 오른쪽 위 알약(지금 "1번 사대" 자리).
- **기록 띠**: 시안처럼 사대 1~5 칸(이름, 명중 수, 클레이별 O/X 칸), 차례인 칸은 검은 칸, 오른쪽 큰 숫자는 차례인 학생의 명중/클레이.
- **총열**: `assets/gun.png`를 캔버스 위 `<img>`로, 시안과 같은 위치(`translate(-3.6%, -8%)`), 사격 상태에서만 보이게.

- [ ] **Step 1:** 구현
- [ ] **Step 2:** 회귀 테스트 PASS
- [ ] **Step 3:** 자동 점검 스크립트(아래 Task 12)로 2명 접속 → 이름 고르기 → 영점 줄 → 교대 사격 → 조 끝 기록 저장까지 확인
- [ ] **Step 4:** 커밋 `feat: 조별 교대 사격, 모드별 진행, 절제된 판정 표시`

---

### Task 11: 패널 (`src/host-panels.mjs`)

**Files:** Create `src/host-panels.mjs`; Modify `host.html`, `host.mjs`

**Interfaces:**
- Consumes: Task 1, 2, 3, 4
- Produces: `openPanel(kind: 'mode'|'setup'|'rank'|'records', ctx)` — 첫 화면 위에 뜨는 흰 패널(오른쪽에서 들어옴, Esc·바깥 클릭으로 닫힘, 포커스는 패널 첫 입력으로 이동하고 닫으면 메뉴 버튼으로 복귀)
  - **모드**: 시안의 메뉴(영점사격 / 연습 쉬움·보통·어려움 / 스테이지 / 평가). 고르면 settings 저장, 메뉴 옆 표시 갱신.
  - **수업 설정**: 화면 폭(m), 사대 거리(m), 풀 신호 뒤 대기(초), 트랩하우스 위에서만 콜, 1인당 클레이 수(5/10/15/25), 반 명단 붙여넣기(textarea + "명단 읽기" → 미리보기 "2학년 3반 28명, A~F조" + 오류 줄 목록 → "저장"). 저장은 학년·반 단위로 **같은 반 명단만 교체**(다른 반은 유지).
  - **순위**: 위 탭 [반 순위 | 전체 순위], [이번 주 | 전체], 학년은 첫 화면에서 고른 학년. 전체 순위는 같은 학년 개인 순위 상위 20, 반 순위는 반 평균. 기록이 없으면 "스테이지 모드로 쏘면 순위가 생겨요."
  - **기록과 평가지**: 기록 수 요약, 버튼 [평가 기록 내려받기(CSV)] [연습·스테이지·영점 기록 내려받기(CSV)] [백업 파일 저장] [백업 파일 불러오기]. 불러오기는 `fromBackup` → null이면 "클레이샷 백업 파일이 아니에요." 불러오면 명단·기록을 **덮어쓰기 전에 확인**. 안내 문구 "기록은 이 컴퓨터에만 있어요. 평가가 끝나면 꼭 내려받으세요."
- localStorage 저장 실패(용량)는 패널 안에 "저장하지 못했어요. 백업 파일을 저장하고 오래된 기록을 정리하세요."

- [ ] **Step 1:** 구현 → **Step 2:** 회귀 PASS → **Step 3:** 브라우저에서 명단 붙여넣기→저장→첫 화면 반 줄 반영, CSV 내려받기 파일을 열어 한글 확인 → **Step 4:** 커밋 `feat: 모드·수업 설정·순위·기록 패널`

---

### Task 12: 끝까지 점검과 캡처

**Files:** 스크래치패드 점검 스크립트(저장소 밖), `assets/home-l.jpg`, `assets/home-r.jpg`

- [ ] **Step 1:** 헤드리스 Chrome(CDP) + `?local` 신호로 큰 화면 1 + 핸드폰 탭 3개(A조 2명, B조 1명):
  1. 명단(2학년 3반 3명, A·A·B) 저장 → 반 선택 → 사대 입장
  2. 세 폰 이름 고르기 → 큰 화면 "3명 중 3명", 발판 A조 2명 `영점 맞추는 중`, 사격 시작 비활성
  3. 영점 줄 2명 차례로 완료 → 사격 시작 활성
  4. 연습 shots=5로 교대 사격 끝까지(`window.__range` 자동 조준) → 기록 2건 저장
  5. 다음: B조 → B조 폰에 `turn`, A조 폰에 `wait`
  6. 스테이지·평가 모드 각 한 번(평가 방향 비율 기록 확인)
  7. 콘솔 오류 0
- [ ] **Step 2:** 새 사격 화면 캡처로 `assets/home-l.jpg`(조준 장면), `assets/home-r.jpg`(명중 장면) 교체, 첫 화면 다시 캡처 `제작과정/27-build-final-home.png`
- [ ] **Step 3:** `node --test "tests/*.test.mjs"` 전부 PASS
- [ ] **Step 4:** 커밋 `chore: 2단계 점검, 첫 화면 캡처 교체`

GitHub 올리기는 하지 않는다 (교사에게 물어본다).
