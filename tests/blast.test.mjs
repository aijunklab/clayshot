import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blastFrame, BLAST_MS } from '../src/blast.mjs'

test('blastFrame: 불꽃은 빠르게, 연기는 천천히, 끊김 없이 이어진다', () => {
  assert.equal(blastFrame(-3), 0)
  assert.equal(blastFrame(64), 2)
  assert.equal(blastFrame(128), 4)
  assert.equal(blastFrame(BLAST_MS), 20)
})
