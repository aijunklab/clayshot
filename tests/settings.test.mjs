import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeSettings, DEFAULT_SETTINGS } from '../src/settings.mjs'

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
test('practice defaults are beginner friendly', () => {
  assert.deepEqual({ ...DEFAULT_SETTINGS }, { widthM: 1.4, distanceM: 3.5, patternScale: 1.5, speed: 25, lead: false, pullDelay: 1.15, holdCheck: true, zeroOnly: false })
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
test('zero-only mode is off by default and must be boolean', () => {
  assert.equal(DEFAULT_SETTINGS.zeroOnly, false)
  assert.equal(sanitizeSettings({ zeroOnly: true }).zeroOnly, true)
  assert.equal(sanitizeSettings({ zeroOnly: 'y' }).zeroOnly, false)
})
