import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHeatmap, evaluateDay, hasGuardrails, isStopValid } from './guardrails.js'

const long = (over = {}) => ({ id: 'a', date: '2026-12-10', direction: 'long', entryPrice: 100, exitPrice: 104, quantity: 10, stopLoss: 98, ...over })
const ALL = { stopLossRequired: true, maxDailyLoss: 100, maxTradesPerDay: 3, maxRiskPerTrade: 50 }

test('no guardrails or no trades is gray', () => {
  assert.equal(evaluateDay([long()], null).status, 'gray')
  assert.equal(evaluateDay([long()], { stopLossRequired: false }).status, 'gray')
  assert.equal(evaluateDay([], ALL).status, 'gray')
  assert.equal(evaluateDay([long({ isDraft: true })], ALL).status, 'gray')
})

test('all rules held is green, even on a losing day', () => {
  assert.equal(evaluateDay([long()], ALL).status, 'green')
  const losing = long({ exitPrice: 98.5 }) // -15, risk 20
  assert.equal(evaluateDay([losing], ALL).status, 'green')
})

test('stop loss: missing, zero, wrong side and short rules', () => {
  assert.equal(isStopValid(long({ stopLoss: '' })), false)
  assert.equal(isStopValid(long({ stopLoss: 0 })), false)
  assert.equal(isStopValid(long({ stopLoss: 101 })), false)
  assert.equal(isStopValid(long({ direction: 'short', stopLoss: 102 })), true)
  assert.equal(isStopValid(long({ direction: 'short', stopLoss: 98 })), false)
  const result = evaluateDay([long({ stopLoss: '' })], { stopLossRequired: true })
  assert.equal(result.status, 'red')
  assert.equal(result.failures[0].rule, 'stopLoss')
})

test('daily loss uses net realised P&L; a limit-exact loss passes', () => {
  const g = { maxDailyLoss: 100 }
  assert.equal(evaluateDay([long({ exitPrice: 90 })], g).status, 'green') // -100
  assert.equal(evaluateDay([long({ exitPrice: 89.9 })], g).status, 'red') // -101
  assert.equal(evaluateDay([long({ exitPrice: 85 }), long({ exitPrice: 120 })], g).status, 'green') // net +50
})

test('trade count over the limit fails, at the limit passes', () => {
  const g = { maxTradesPerDay: 2 }
  assert.equal(evaluateDay([long(), long()], g).status, 'green')
  assert.equal(evaluateDay([long(), long(), long()], g).status, 'red')
})

test('risk per trade fails on the single riskiest trade; unknown risk is left to the stop rule', () => {
  const g = { maxRiskPerTrade: 50 }
  assert.equal(evaluateDay([long({ stopLoss: 94 })], g).failures[0].rule, 'riskPerTrade') // risk 60
  assert.equal(evaluateDay([long({ stopLoss: '' })], g).status, 'green')
})

test('hasGuardrails needs one active rule', () => {
  assert.equal(hasGuardrails({ stopLossRequired: false, maxDailyLoss: null }), false)
  assert.equal(hasGuardrails({ maxTradesPerDay: 3 }), true)
})

test('heatmap grid is Sunday-first, ends in the current week and hides future days', () => {
  const today = new Date(2026, 11, 18) // Friday
  const { columns, counts } = buildHeatmap([long({ date: '2026-12-10' }), long({ date: '2026-12-17', stopLoss: '' })], ALL, { weeks: 4, today })
  assert.equal(columns.length, 4)
  assert.ok(columns.every((column) => column.length === 7))
  const last = columns[3]
  assert.equal(last[5].dateKey, '2026-12-18')
  assert.equal(last[5].future, false)
  assert.equal(last[6].future, true)
  const flat = columns.flat()
  assert.equal(flat.find((cell) => cell.dateKey === '2026-12-10').status, 'green')
  assert.equal(flat.find((cell) => cell.dateKey === '2026-12-17').status, 'red')
  assert.equal(counts.green, 1)
  assert.equal(counts.red, 1)
})
