# 클레이샷 1단계: 시험판(연결·조준·준비 동작·한 발) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 핸드폰 1대로 큰 화면의 3번 사대 렌더 배경 위 클레이를 쏴 보며, 연결 지연·준비 동작 인식·명중 손맛을 실제 학교 환경에서 잴 수 있는 시험판을 만든다.

**Architecture:** 빌드 없는 ES 모듈 정적 웹페이지 두 개(큰 화면 `host.html`, 핸드폰 `phone.html`). 계산(조준 기하, 준비 동작, 클레이 비행·판정, 메시지 검증)은 DOM 없는 순수 모듈로 나눠 `node --test`로 검증한다. 연결은 WebRTC 데이터 채널을 Firebase Realtime Database 시그널링으로 맺고, 5초 안에 열리지 않으면 같은 Firebase 경로를 중계로 쓴다. 이 계획의 모듈은 2단계(경기 진행·설정·명단·기록), 3단계(심판 화면), 4단계(배경 5장·효과·배포)가 그대로 이어 쓴다.

**Tech Stack:** HTML/CSS/JS(ES 모듈, 프레임워크 없음), Canvas 2D, WebRTC, Firebase JS SDK 13.5.1(gstatic CDN, 매치데이와 같은 버전), Node 내장 테스트(`node --test`), Blender 5.3(렌더·카메라 값 내보내기).

**Spec:** `docs/superpowers/specs/2026-12-22-clayshot-design.md`

## Global Constraints

- 정적 페이지, 빌드·npm 의존성 없음. 테스트는 `npm test` = `node --test "tests/*.test.mjs"` (매치데이와 같음).
- https 필수(센서 권한). 아이폰은 버튼을 눌러 `DeviceOrientationEvent.requestPermission()`을 받은 뒤에만 센서를 읽는다.
- 이름은 한 곳: `src/brand.mjs`의 `APP_NAME = '클레이샷'`.
- Firebase 프로젝트 `aijunklab-476ac`, 설정 값은 매치데이 `firebase-config.mjs`와 같다. 경로는 **`clayshot/<6자리 코드>`만** 쓴다 (매치데이 `rooms`, `teachers`를 건드리지 않음).
- **Firebase 규칙 게시와 GitHub Pages 공개는 되돌리기 어려운 외부 변경: 실행 전 교사 확인 필수.**
- 디자인: 매치데이 토큰(Pretendard, `--num` Bahnschrift, 흰 바탕 `#fff`·글씨 `#111`, 검은 채움/선 버튼)을 가져오되 강조색은 클레이 주황 `#F26A1B` 하나. UI 작업 전 frontend-design 스킬. AI 티(장식 라벨, 대문자 라벨, 화살표 붙은 버튼) 금지.
- 사용자 지시: 첫 화면·갈아엎은 화면·지적받은 화면을 `클레이사격/제작과정/`에 캡처해 둔다.
- 주석은 한글, WHY만. 함수·변수는 camelCase.

## Review Focus

1. **센서 권한 거부·센서 없음**(데스크톱 브라우저, 고장 난 자이로): 핸드폰 화면이 멈추지 않고 "이 기기는 조준 센서를 쓸 수 없어요. 예비 기기를 쓰세요"를 보여야 한다 → Task 5 테스트 `noSensorMessage`.
2. **직접 연결 실패**(학교 와이파이 기기 간 차단): 5초 뒤 중계로 넘어가고 큰 화면에 "중계 연결"이 표시되어야 한다 → Task 4 테스트 `falls back to relay after timeout`.
3. **핸드폰 화면 꺼짐·앱 전환 후 복귀**: 같은 방에 다시 붙어 조준이 이어져야 한다 → Task 4 테스트 `rejoin keeps peer id`.
4. **영점 전 발사·조준점 화면 밖**: 영점 전에는 클레이가 나가지 않고, 화면 밖 조준은 가장자리에 붙어 보이되 판정은 실제 방향으로 한다 → Task 1 `clamps display but not ray`, Task 6 수동 확인.
5. **이상한 메시지**(다른 사람이 같은 코드로 보낸 값, NaN, 거대한 수): 큰 화면이 무시해야 한다 → Task 4 `sanitizeMessage` 테스트.

---

## File Structure

```
클레이사격/
  package.json                 npm test 스크립트만
  .gitignore                   .superpowers/, *.blend, *.blend1
  host.html / host.mjs         큰 화면: 방 열기, QR, 배경·클레이·조준점 그리기, 판정, 지연 표시
  phone.html / phone.mjs       핸드폰: 센서 권한, 영점, 준비 동작, 발사, 진동·총소리
  style.css                    공용 토큰 (매치데이 계열 + 클레이 주황)
  src/brand.mjs                APP_NAME
  src/aim.mjs                  방향 센서 → 조준 각도, 각도 → 화면 좌표/광선
  src/gesture.mjs              준비 동작(세움 → 견착 → 멈춤) 상태 기계
  src/trap.mjs                 클레이 발사·비행, 카메라 투영, 명중 판정
  src/protocol.mjs             메시지 모양과 sanitizeMessage
  src/link.mjs                 WebRTC + Firebase 시그널링 + 중계 대체
  src/firebase-config.mjs      매치데이와 같은 값
  assets/range-3.jpg           3번 사대 배경 (1920×1080)
  assets/clay-low|mid|high.png 클레이 스프라이트
  assets/cams.json             사대별 Blender 카메라 값 (이번엔 3번만)
  assets/sfx/shot.mp3, break.mp3  CC0 효과음
  database.rules.clayshot.json 매치데이 규칙 + clayshot 경로 (교사가 콘솔에 붙여 넣을 전체본)
  tests/*.test.mjs
  제작과정/
```

---

### Task 1: 조준 기하 (`src/aim.mjs`)

**Files:** Create `package.json`, `.gitignore`, `src/brand.mjs`, `src/aim.mjs`, `tests/aim.test.mjs`

**Interfaces:**
- Produces:
  - `forwardFromOrientation(alpha: number, beta: number, gamma: number) -> [x, y, z]` — W3C deviceorientation 각도(도)로 만든 회전 행렬에 기기 +Y축(핸드폰 윗변, 총구)을 곱한 지구 좌표 단위 벡터 (z = 위).
  - `aimAngles(forward, center) -> { yaw, pitch }` — 영점 때 저장한 `center` 벡터 기준, 수직축 둘레 좌우각과 높이각 차이(라디안). 오른쪽 +, 위 +.
  - `screenGeometry({ widthM, distanceM, aspect = 16/9 }) -> { widthM, heightM, distanceM }`
  - `anglesToScreen({ yaw, pitch }, geo) -> { u, v, inside }` — 화면 중심 0, 가장자리 ±1. `u = distanceM·tan(yaw) / (widthM/2)`, `v`도 같은 방식(heightM). `inside`는 |u|,|v| ≤ 1.
  - `clampToScreen({ u, v }) -> { u, v }`

- [ ] **Step 1: 실패하는 테스트 작성** — `tests/aim.test.mjs`
```js
test('flat phone pointing north gives forward north', () => {
  const f = forwardFromOrientation(0, 0, 0)
  assert.deepEqual(f.map(n => Math.round(n * 1000) / 1000), [0, 1, 0])
})
test('phone tilted up 90 points up', () => {
  assert.ok(forwardFromOrientation(0, 90, 0)[2] > 0.999)
})
test('pointing at screen edge maps to u = 1', () => {
  const geo = screenGeometry({ widthM: 3, distanceM: 6 })
  const yaw = Math.atan(1.5 / 6)
  assert.ok(Math.abs(anglesToScreen({ yaw, pitch: 0 }, geo).u - 1) < 1e-9)
})
test('clamps display but not ray', () => {
  const geo = screenGeometry({ widthM: 3, distanceM: 6 })
  const p = anglesToScreen({ yaw: 0.6, pitch: 0 }, geo)
  assert.equal(p.inside, false); assert.ok(p.u > 1)
  assert.equal(clampToScreen(p).u, 1)
})
test('aimAngles relative to center: 10 degrees right', () => {
  const c = forwardFromOrientation(0, 0, 0)
  const f = forwardFromOrientation(-10, 0, 0)   // alpha는 반시계가 +이므로 오른쪽은 -
  assert.ok(Math.abs(aimAngles(f, c).yaw - 10 * Math.PI / 180) < 1e-6)
})
```
- [ ] **Step 2: `npm test` → FAIL (모듈 없음)**
- [ ] **Step 3: 구현** — `package.json`은 매치데이와 같은 모양(`"type":"module"`, `"test": "node --test \"tests/*.test.mjs\""`). 회전 행렬은 W3C 명세의 ZXY 순서(`R = Rz(alpha)·Rx(beta)·Ry(gamma)`).
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: `git init` 후 커밋** `feat: 조준 기하`

### Task 2: 준비 동작 (`src/gesture.mjs`)

**Interfaces:**
- Consumes: Task 1의 `forward` 벡터, `aimAngles`.
- Produces: `createGesture({ upZ = 0.87, aimPitchMax = 0.44, stillSpeed = 0.35, stillMs = 300 }) -> { feed(forward, center, tMs) -> 'idle'|'raised'|'mounted'|'ready' , reset() }`
  - `raised`: `forward[2] > upZ` (총구가 위, 귀 옆).
  - `mounted`: raised 이후 |pitch| < `aimPitchMax`(약 25°).
  - `ready`: mounted 상태에서 각속도 < `stillSpeed` rad/s가 `stillMs` 동안 유지. 한 번 `ready`를 낸 뒤에는 `reset()` 전까지 다시 내지 않는다.

- [ ] **Step 1: 테스트** — `tests/gesture.test.mjs`
```js
test('raise then mount then hold still gives ready once', () => { /* up 벡터 5프레임 → 정면 벡터 20프레임(16ms 간격) → 마지막 결과 'ready', 이후 같은 입력에도 'ready' 재발생 없음(반환은 'mounted') */ })
test('mount without raising never readies', () => { /* 정면 벡터만 1초 → 'idle' */ })
test('shaky aim does not ready', () => { /* 정면 ± 0.05rad 지그재그 16ms 간격 → 'mounted' 유지 */ })
```
- [ ] **Step 2: FAIL 확인** → **Step 3: 구현** → **Step 4: PASS** → **Step 5: 커밋** `feat: 준비 동작 인식`

### Task 3: 클레이 비행·투영·판정 (`src/trap.mjs`) + 카메라 값 내보내기

**Files:** Create `src/trap.mjs`, `tests/trap.test.mjs`, `assets/cams.json`, `assets/range-3.jpg`, `assets/clay-*.png`

**Interfaces:**
- Produces:
  - `cams.json`: `{ "3": { "pos": [x,y,z], "rotEulerXYZ": [rx,ry,rz], "lensMm": 24, "sensorMm": 36, "resolution": [1920,1080] } }` — Blender `range.blend`의 `Cam3`에서 그대로 읽어 쓴다. 좌표계는 Blender 그대로(x 오른쪽, y 앞, z 위, 미터). 트랩하우스 중심 `(0, 15, 0.35)`, 윗면 0.8m.
  - `launchClay({ dir: 'left'|'center'|'right', rand: () => number, speed = 30 }) -> clay` — 발사점 `(0, 15, 0.9)`. 좌우각: center |θ| ≤ 10°, left −35°~−10°, right 10°~35°. 올려 쏘는 각 8°~12°.
  - `clayAt(clay, tSec) -> { pos:[x,y,z], alive:boolean }` — 중력 9.81, 공기저항 `a = −0.01·|v|·v`, 60Hz 고정 스텝 적분. z < 0 또는 t > 4초면 `alive:false`.
  - `project(cam, pos) -> { px, py, depth } | null` — 핀홀, `fx = lensMm / sensorMm · resolution[0]`. 카메라 뒤면 null.
  - `rayFromScreen(cam, u, v) -> { origin, dir }` — Task 1의 `u, v`(±1)를 같은 카메라의 광선으로. (큰 화면이 보여 주는 조준점 = 판정 광선)
  - `judgeShot({ clay, tSec, ray, patternScale = 1, lead = true }) -> { hit, smoke, missM }`
    - 클레이까지 거리 d, `lead`면 판정 위치는 `clayAt(clay, tSec + d / 400)`.
    - 산탄 원 반지름 `r = 0.0125·d·patternScale`, 35m 넘으면 `r *= max(0, 1 − (d − 35)/15)`.
    - 광선과 클레이 중심의 수직 거리 `m`. `hit = m ≤ r + 0.055`, `smoke = m ≤ 0.2·r`, `missM = max(0, m − r − 0.055)` (연습 화면의 "얼마나 빗나갔는지").

- [ ] **Step 1: Blender에서 내보내기** — 열려 있는 `range.blend`에서 `Cam3` 값을 `assets/cams.json`으로, 시안 렌더를 `assets/range-3.jpg`로, `clay-low/mid/high.png`를 `assets/`로 복사.
- [ ] **Step 2: 테스트** — `tests/trap.test.mjs`
```js
test('trap house top projects near screen center horizontally', () => { const p = project(cam3, [0, 15, 0.8]); assert.ok(Math.abs(p.px - 960) < 2) })
test('center clay stays within 10 degrees', () => { /* rand 0..1 여러 값으로 1초 뒤 |atan2(x, y-15)| ≤ 10° */ })
test('clay falls below ground before 4s or is dead at 4s', () => {})
test('aiming exactly at future position hits and is smoke', () => {})
test('without lead, aiming at current position of fast crossing clay misses at 30m', () => {})
test('beyond 50m nothing hits', () => {})
test('rayFromScreen(0,0) passes through screen center pixel', () => {})
```
- [ ] **Step 3: FAIL** → **Step 4: 구현** → **Step 5: PASS** → **Step 6: 커밋** `feat: 클레이 비행과 명중 판정`

### Task 4: 메시지와 연결 (`src/protocol.mjs`, `src/link.mjs`) + Firebase 규칙

**Interfaces:**
- Produces (`protocol.mjs`):
  - 핸드폰→큰 화면: `{ t:'aim', yaw, pitch }`(초당 30회, 순서 없음·재전송 없음 채널), `{ t:'calib' }`, `{ t:'ready' }`, `{ t:'fire', seq }`, `{ t:'pong', id }`
  - 큰 화면→핸드폰: `{ t:'result', seq, hit, smoke }`, `{ t:'state', phase:'calib'|'wait'|'flying' }`, `{ t:'ping', id }`
  - `sanitizeMessage(raw) -> msg | null` — 모르는 `t`, 숫자 아님, `|yaw|,|pitch| > π`, `seq`가 0~9999 정수 아님 → null.
- Produces (`link.mjs`):
  - `hostLink({ code, signal, rtc, onPeer, onMessage }) -> { send(peerId, msg), close() }`
  - `phoneLink({ code, peerId, signal, rtc, onMessage, onMode }) -> { send(msg), close() }` — `onMode('direct'|'relay')`.
  - `signal`은 `{ write(path, value), watch(path, cb) -> unsubscribe, remove(path) }` 모양. 실제는 Firebase, 테스트는 메모리 가짜(`tests/fake-signal.mjs`).
  - `rtc`는 `() => RTCPeerConnection` 공장. 테스트는 열리지 않는 가짜를 넘겨 중계 대체를 확인.
  - Firebase 경로: `clayshot/<code>/host`(생성 시각), `clayshot/<code>/peers/<peerId>/{offer,answer,iceH,iceP}`, `clayshot/<code>/relay/<peerId>/{up,down}`. STUN `stun:stun.l.google.com:19302`. 직접 채널이 **5초** 안에 안 열리면 중계. 중계의 `aim`은 같은 키 덮어쓰기(`up/aim`), 나머지는 push 목록.
  - `peerId`는 핸드폰 `sessionStorage`에 두어 새로고침·화면 꺼짐 뒤 같은 값으로 다시 붙는다.

- [ ] **Step 1: 테스트** — `tests/protocol.test.mjs`(`sanitizeMessage` 정상/거부 6가지), `tests/link.test.mjs`:
```js
test('falls back to relay after timeout', async () => { /* 가짜 rtc는 열리지 않음, 가짜 시계 5초 → onMode('relay'), send({t:'fire',seq:1})가 hostLink onMessage에 도착 */ })
test('relay aim overwrites instead of piling up', async () => { /* aim 100번 → 가짜 signal의 up/aim 키 1개 */ })
test('rejoin keeps peer id', async () => { /* 같은 peerId로 phoneLink 두 번 → onPeer 한 명 */ })
```
- [ ] **Step 2: FAIL** → **Step 3: 구현** → **Step 4: PASS**
- [ ] **Step 5: 규칙 작성** — `database.rules.clayshot.json` = 매치데이 `database.rules.json` 전체 + 아래 경로. (규칙: 6자리 코드만, 방 전체 2MB 미만 수준 크기 검증, 로그인 없이 읽기·쓰기 — 코드가 열쇠, 경기 끝나면 큰 화면이 `clayshot/<code>` 삭제)
```json
"clayshot": { "$code": {
  ".read": "$code.matches(/^[0-9]{6}$/)",
  ".write": "$code.matches(/^[0-9]{6}$/)",
  "peers": { "$p": { ".validate": "$p.length <= 24" } },
  "relay": { "$p": { ".validate": "$p.length <= 24" } }
} }
```
- [ ] **Step 6: 교사 확인 후 게시** — 교사에게 바뀌는 부분(clayshot 경로 추가, 매치데이 부분 그대로)을 보여 주고 허락받는다. 허락되면 매치데이 `docs/firebase-setup.md` 6번처럼 콘솔 규칙 탭에 전체본을 붙여 넣고 게시(교사가 하거나, 교사가 요청하면 브라우저로 대신). 게시 뒤 매치데이 `rooms/<코드>` 읽기 200 그대로인지 확인.
- [ ] **Step 7: 커밋** `feat: 메시지 검증과 직접/중계 연결`

### Task 5: 핸드폰 화면 (`phone.html`, `phone.mjs`)

**Interfaces:**
- Consumes: Task 1 `forwardFromOrientation`, `aimAngles`; Task 2 `createGesture`; Task 4 `phoneLink`, 메시지.
- Produces: 순수 함수 `phoneView(state) -> { title, body, button? }` (화면 글 결정, 테스트 대상). 상태: `'perm'|'nosensor'|'calib'|'aim'|'flying'|'result'`.

화면 흐름(한 화면에 큰 버튼 하나):
1. `perm`: "센서 켜기" → 아이폰이면 `requestPermission`. 1초 안에 deviceorientation 값이 안 오거나 거부 → `nosensor`.
2. `calib`: "화면 가운데를 겨누고 누르세요" → 누르면 `center` 저장, `{t:'calib'}`.
3. `aim`: 준비 동작 안내 그림(귀 옆 → 견착) + 작은 "버튼으로 쏘기"와 "영점 다시". 30Hz로 `aim` 전송. `ready`가 되면 `{t:'ready'}`.
4. `flying`: 화면 전체가 방아쇠. 누르면 `{t:'fire', seq}`, 총소리(`assets/sfx/shot.mp3`, 미리 디코드한 AudioBuffer), `navigator.vibrate(60)`. 두 발까지.
5. `result`: "명중" / "스모크볼" / "실중" 크게, 1.5초 뒤 `aim`.

- [ ] **Step 1: 테스트** — `tests/phone-view.test.mjs`: `noSensorMessage`(nosensor → body에 "예비 기기" 포함), `flying shows two shots left`, `result smoke shows 스모크볼`.
- [ ] **Step 2: FAIL** → **Step 3: 구현** (frontend-design 스킬 먼저, 매치데이 토큰) → **Step 4: PASS**
- [ ] **Step 5: 브라우저 확인** — 데스크톱 크롬 기기 에뮬레이션(센서 패널)으로 perm→calib→aim 흐름, 첫 화면 캡처를 `제작과정/01-phone-first.png`로.
- [ ] **Step 6: 커밋** `feat: 핸드폰 총 화면`

### Task 6: 큰 화면 시험판 (`host.html`, `host.mjs`, `style.css`)

**Interfaces:**
- Consumes: Task 1 `screenGeometry`, `anglesToScreen`, `clampToScreen`; Task 3 전부; Task 4 `hostLink`, 메시지.
- Produces: 2단계가 이어 쓸 `createRange(canvas, cam, assets) -> { setAim(u,v), launch(dir), fire() -> result, tick(t) }`

동작:
- 열면 6자리 코드를 만들어 `clayshot/<code>/host`에 쓰고, 핸드폰 주소 QR(`phone.html#<code>`)과 코드를 크게 보여 준다. QR은 외부 라이브러리 없이 작은 QR 인코더를 `src/qr.mjs`로 넣는다(byte 모드, 오류정정 M, 버전 자동 — 30줄 내외 구현이 어렵다면 MIT 단일 파일 qrcode-generator를 `vendor/`에 복사, 라이선스 동봉).
- 설정 칸: 화면 폭(m), 사로 거리(m), 판정 원 배율(0.5~2, 기본 1), 리드 켜기, 클레이 속도(20~35m/s, 기본 30). localStorage에 저장.
- 그리기: `range-3.jpg`를 화면에 꽉 차게(16:9 고정, 남는 곳 흰색), 클레이는 `project`한 위치에 스프라이트를 **실제 크기의 2배 + 흰 테두리(drop-shadow 2px·6px)**로, 높이각에 따라 low/mid/high 선택. 조준점은 흰 원+십자(시안과 같음).
- 핸드폰 `ready` → 0~0.3초 뒤 `launch` (방향은 left/center/right 무작위). `fire` → 그 순간 화면에 그려진 조준점으로 `rayFromScreen` → `judgeShot` → 결과를 핸드폰에 보냄.
- 효과(시험판 수준): 명중 → 클레이 스프라이트를 3조각으로 잘라 회전·낙하 + 주황 가루 원 40개 퍼짐, 스모크볼 → 가루만 + 200ms 슬로모션, `break.mp3`. 빗나감 → 그대로 비행.
- 측정 표시(시험판 전용, 오른쪽 위 작게): 연결 방식(직접/중계), 왕복 지연 ms(1초마다 ping, 최근 10개 중앙값), 명중/쏜 수.

- [ ] **Step 1: 테스트** — `tests/range.test.mjs`: `createRange`를 가짜 2D 컨텍스트로 만들어 `launch('center')` 후 `tick`으로 클레이가 그려지는지(drawImage 호출), 조준점을 클레이 미래 위치에 두고 `fire()` → `hit:true`.
- [ ] **Step 2: FAIL** → **Step 3: 구현** (frontend-design 스킬 먼저) → **Step 4: PASS**
- [ ] **Step 5: 브라우저 확인** — 로컬에서 큰 화면과 핸드폰 페이지를 PC 탭 두 개로 열고(핸드폰 탭은 센서 에뮬레이션) 조준·발사·명중 효과 확인. 첫 화면 캡처 `제작과정/02-host-first.png`.
- [ ] **Step 6: 효과음** — CC0 총소리·깨지는 소리를 찾아 `assets/sfx/`에, 출처를 `assets/sfx/CREDITS.md`에.
- [ ] **Step 7: 커밋** `feat: 큰 화면 시험판`

### Task 7: 실제 기기로 재기

- [ ] **Step 1: 교사 확인 후 https에 올리기** — 핸드폰 센서는 https가 필요하다. 매치데이처럼 aijunklab 계정 새 공개 repo(`aijunklab/clayshot`)의 GitHub Pages에 올리되 **사이트(ai.junklab)에는 등록하지 않는다**. 올리기 전 교사 허락. 매치데이 방식대로 개인 이메일이 든 history는 올리지 않고 고아 브랜치 스냅샷 커밋.
- [ ] **Step 2: 측정표 작성** — `docs/시험판-측정표.md`: 환경(학교 와이파이 / 교사 핫스팟 / LTE) × 항목(연결 방식, 왕복 지연 중앙값, 준비 동작 10번 중 인식 횟수, 버튼 발사 정상, 10발 명중 수, 손맛 한 줄 메모). 아이폰·안드로이드 각 1대 이상.
- [ ] **Step 3: 교사에게 측정표와 함께 시험 요청** — 결과로 2단계 계획(경기 진행·설정·명단·기록)의 난이도 기준값과 준비 동작 임계값을 정한다.
