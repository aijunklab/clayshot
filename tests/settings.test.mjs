import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeSettings, DEFAULT_SETTINGS, LEVELS, withLevel } from '../src/settings.mjs'

test('empty or zero width falls back to default', () => {
  assert.equal(sanitizeSettings({ widthM: 0 }).widthM, DEFAULT_SETTINGS.widthM)
  assert.equal(sanitizeSettings({ widthM: NaN }).widthM, DEFAULT_SETTINGS.widthM)
})
test('values are clamped to their ranges', () => {
  const s = sanitizeSettings({ widthM: 50, distanceM: 0.2, patternScale: 9, speed: 5 })
  assert.deepEqual([s.widthM, s.distanceM, s.patternScale, s.speed], [10, 1, 2, 20])
})
test('lead must be boolean', () => assert.equal(sanitizeSettings({ lead: 'no' }).lead, DEFAULT_SETTINGS.lead))
test('garbage input gives defaults', () => assert.deepEqual(sanitizeSettings('x'), DEFAULT_SETTINGS))
test('parseSettings survives corrupt JSON', async () => {
  const { parseSettings } = await import('../src/settings.mjs')
  assert.deepEqual(parseSettings('{oops'), DEFAULT_SETTINGS)
})
test('default is the intro practice level', () => {
  assert.equal(DEFAULT_SETTINGS.level, 'intro')
  assert.deepEqual(
    [DEFAULT_SETTINGS.speed, DEFAULT_SETTINGS.patternScale, DEFAULT_SETTINGS.lead, DEFAULT_SETTINGS.hitBox],
    [LEVELS.intro.speed, LEVELS.intro.patternScale, LEVELS.intro.lead, LEVELS.intro.hitBox])
})
test('pull delay is clamped to 0..3 seconds', () => {
  assert.equal(sanitizeSettings({ pullDelay: 9 }).pullDelay, 3)
  assert.equal(sanitizeSettings({ pullDelay: 0 }).pullDelay, 0)
})
test('hold check is on by default and must be boolean', () => {
  assert.equal(DEFAULT_SETTINGS.holdCheck, true)
  assert.equal(sanitizeSettings({ holdCheck: false }).holdCheck, false)
  assert.equal(sanitizeSettings({ holdCheck: 1 }).holdCheck, true)
})
test('수업 모드, 1인당 클레이 수, 지난 반', () => {
  assert.deepEqual([DEFAULT_SETTINGS.mode, DEFAULT_SETTINGS.shots, DEFAULT_SETTINGS.lastClass], ['practice', 10, null])
  const s = sanitizeSettings({ mode: 'x', shots: 7, lastClass: { grade: 2, cls: 'a' } })
  assert.deepEqual([s.mode, s.shots, s.lastClass], ['practice', 10, null])
  const t = sanitizeSettings({ mode: 'stage', shots: 25, lastClass: { grade: 2, cls: 3 } })
  assert.deepEqual([t.mode, t.shots, t.lastClass], ['stage', 25, { grade: 2, cls: 3 }])
  assert.equal('zeroOnly' in DEFAULT_SETTINGS, false)
})
test('levels get harder: faster, smaller hit area, lead only on hard', () => {
  const [e, n, h] = ['easy', 'normal', 'hard'].map((k) => LEVELS[k])
  assert.ok(e.speed < n.speed && n.speed < h.speed)
  assert.ok(e.patternScale > n.patternScale && n.patternScale > h.patternScale)
  assert.ok(e.hitBox > n.hitBox && n.hitBox > h.hitBox && h.hitBox === 0)
  assert.deepEqual([e.lead, n.lead, h.lead], [false, false, true])
})
test('withLevel applies a level and keeps the room setup', () => {
  const s = withLevel({ ...DEFAULT_SETTINGS, widthM: 2.2 }, 'hard')
  assert.deepEqual([s.level, s.speed, s.lead, s.widthM], ['hard', LEVELS.hard.speed, true, 2.2])
})
test('unknown level falls back to intro', () => assert.equal(sanitizeSettings({ level: 'insane' }).level, 'intro'))
test('levels get tighter and faster step by step', () => {
  const l = ['intro', 'easy', 'normal', 'hard'].map((k) => LEVELS[k])
  for (let i = 1; i < l.length; i++) assert.ok(l[i].hitBox < l[i - 1].hitBox && l[i].patternScale < l[i - 1].patternScale && l[i].pace > l[i - 1].pace)
})

test('평가: 라운드 수 1~4, 라운드당 클레이 5/10/15/25', () => {
  assert.equal(DEFAULT_SETTINGS.evalRounds, 1); assert.equal(DEFAULT_SETTINGS.evalClays, 10)
  const s = sanitizeSettings({ evalRounds: 3, evalClays: 25 })
  assert.deepEqual([s.evalRounds, s.evalClays], [3, 25])
  const b = sanitizeSettings({ evalRounds: 9, evalClays: 7 })
  assert.deepEqual([b.evalRounds, b.evalClays], [1, 10])
})

test('코치 항목: 기본 3개, 고친 글은 다듬어 최대 3개, 빈 칸은 뺌', () => {
  assert.equal(DEFAULT_SETTINGS.coachItems.length, 3)
  assert.deepEqual(sanitizeSettings({ coachItems: [' 발을 어깨너비로 ', '', 'x'.repeat(40), '넷', '다섯'] }).coachItems, ['발을 어깨너비로', 'x'.repeat(24), '넷'])
  assert.deepEqual(sanitizeSettings({ coachItems: 'nope' }).coachItems, DEFAULT_SETTINGS.coachItems)
  assert.deepEqual(sanitizeSettings({ coachItems: [] }).coachItems, [])
})

test('조별 대결·1대1 모드와 클레이 수', () => {
  assert.equal(sanitizeSettings({ mode: 'team' }).mode, 'team')
  assert.equal(sanitizeSettings({ mode: 'duel' }).mode, 'duel')
  assert.equal(DEFAULT_SETTINGS.teamClays, 5)
  assert.equal(DEFAULT_SETTINGS.duelClays, 5)
  assert.equal(sanitizeSettings({ teamClays: 10, duelClays: 10 }).teamClays, 10)
  assert.equal(sanitizeSettings({ teamClays: 7 }).teamClays, 5)
})

test('날씨: 아는 값만, 기본은 맑음', () => {
  assert.equal(sanitizeSettings({}).weather, '맑음')
  assert.equal(sanitizeSettings({ weather: '눈' }).weather, '눈')
  assert.equal(sanitizeSettings({ weather: '야간' }).weather, '야간')
  assert.equal(sanitizeSettings({ weather: '태풍' }).weather, '맑음')
})

test('pickWeather: 랜덤은 날씨 중 하나', async () => {
  const { pickWeather } = await import('../src/sky.mjs')
  assert.equal(pickWeather('랜덤', () => 0.99), '야간')
  assert.equal(pickWeather('비'), '비')
  assert.equal(pickWeather('이상'), '맑음')
})
