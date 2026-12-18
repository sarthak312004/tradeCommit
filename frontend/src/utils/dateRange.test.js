import assert from 'node:assert/strict'
import test from 'node:test'
import { ALL_TIME, limitDateRange, rangeFromPreset } from './dateRange.js'

const today = new Date(2026, 11, 18, 12)

test('a Free all-time analytics range defaults to the latest 30 calendar days', () => {
  assert.deepEqual(limitDateRange(ALL_TIME, 30, today), {
    preset: '30d',
    from: '2026-11-19',
    to: '2026-12-18'
  })
})

test('an allowed custom range remains within the rolling window', () => {
  assert.deepEqual(limitDateRange({ preset: 'custom', from: '2026-11-10', to: '2026-12-05' }, 30, today), {
    preset: 'custom',
    from: '2026-11-19',
    to: '2026-12-05'
  })
})

test('a range entirely older than the allowance falls back to the latest 30 days', () => {
  assert.deepEqual(limitDateRange({ preset: 'custom', from: '2026-01-01', to: '2026-01-31' }, 30, today), {
    preset: '30d',
    from: '2026-11-19',
    to: '2026-12-18'
  })
})

test('Pro or missing limits leave the selected range unchanged', () => {
  const selected = rangeFromPreset('7d', today)
  assert.equal(limitDateRange(selected, null, today), selected)
  assert.equal(limitDateRange(selected, undefined, today), selected)
})
