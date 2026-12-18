import assert from 'node:assert/strict'
import test from 'node:test'
import { confidenceLevelIndex, confidenceMood, normalizeConfidence } from './tradeConfidence.js'

test('confidence is an optional whole-number percentage from 0 to 100', () => {
  assert.equal(normalizeConfidence(null), null)
  assert.equal(normalizeConfidence(''), null)
  assert.equal(normalizeConfidence('72'), 72)
  assert.equal(normalizeConfidence(-1), null)
  assert.equal(normalizeConfidence(101), null)
  assert.equal(normalizeConfidence(72.5), null)
})

test('confidence moods follow the slider milestones', () => {
  const milestones = [0, 13, 25, 38, 50, 63, 75, 88]
  assert.deepEqual(
    milestones.map((confidence) => confidenceMood(confidence).emoji),
    ['🎲', '🧐', '🧠', '⚖️', '⚡', '🔥', '🚀', '💎']
  )
  assert.equal(confidenceMood(null).label, 'Feeling positive')
  assert.equal(confidenceLevelIndex(62), 4)
  assert.equal(confidenceLevelIndex(63), 5)
})
