/* ------------------------------------------------------------------
 * Guardrail scoring: pure functions behind the sidebar heatmap.
 *
 * Per calendar day (a journal's own trades only; drafts are ignored):
 *   gray  = no trades that day, or the journal has no guardrails
 *   red   = at least one ACTIVE rule failed
 *   green = trades exist and every active rule held (a losing day within the limit is still green)
 *
 * Rules (a rule that is off is never evaluated):
 *   stopLoss     every trade needs a valid stop: > 0 and on the protective side of entry
 *   dailyLoss    net realised P&L of the day must not be worse than -maxDailyLoss
 *   tradeCount   number of trades must not exceed maxTradesPerDay
 *   riskPerTrade |entry - stop| * quantity of each trade must not exceed maxRiskPerTrade
 *                (trades without a valid stop have unknown risk: the stop-loss rule owns that case)
 * ------------------------------------------------------------------ */
import { getTradePnl, getTradeRisk, dateKeyFromDate, toDateKey } from './tradeMetrics.js'

// The Home page asks the sidebar's Guardrails drawer to open with this window event (after selecting the journal).
export const OPEN_GUARDRAILS_EVENT = 'tradecommit:open-guardrails'

export const RULE = { STOP_LOSS: 'stopLoss', DAILY_LOSS: 'dailyLoss', TRADE_COUNT: 'tradeCount', RISK: 'riskPerTrade' }

export const RULE_LABEL = {
  [RULE.STOP_LOSS]: 'Stop loss',
  [RULE.DAILY_LOSS]: 'Max daily loss',
  [RULE.TRADE_COUNT]: 'Max trades per day',
  [RULE.RISK]: 'Max risk per trade',
}

const num = (value) => {
  if (value === '' || value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export const hasGuardrails = (g) =>
  Boolean(g) && (g.stopLossRequired === true || num(g.maxDailyLoss) > 0 || num(g.maxTradesPerDay) > 0 || num(g.maxRiskPerTrade) > 0)

/** A stop is valid when it is > 0 and protective: below entry for longs, above entry for shorts. */
export const isStopValid = (trade) => {
  const entry = num(trade.entryPrice ?? trade.entry)
  const stop = num(trade.stopLoss)
  if (entry === null || stop === null || stop <= 0) return false
  const isShort = String(trade.direction ?? trade.side ?? '').toLowerCase() === 'short'
  return isShort ? stop > entry : stop < entry
}

const formatter = (currency) => {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 })
  } catch {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
  }
}

/** Scores one day's trades. Returns { status, tradeCount, failures: [{ rule, message }] }. */
export const evaluateDay = (trades, guardrails, currency = 'USD') => {
  const list = Array.isArray(trades) ? trades.filter((trade) => !trade.isDraft) : []
  if (list.length === 0 || !hasGuardrails(guardrails)) return { status: 'gray', tradeCount: list.length, failures: [] }

  const money = formatter(currency)
  const failures = []

  if (guardrails.stopLossRequired) {
    const missing = list.filter((trade) => !isStopValid(trade)).length
    if (missing > 0) failures.push({ rule: RULE.STOP_LOSS, message: `${missing} of ${list.length} trade${list.length === 1 ? '' : 's'} had a missing or invalid stop loss` })
  }

  const maxLoss = num(guardrails.maxDailyLoss)
  if (maxLoss > 0) {
    const net = list.reduce((total, trade) => total + (getTradePnl(trade) ?? 0), 0)
    if (net < -maxLoss) failures.push({ rule: RULE.DAILY_LOSS, message: `Lost ${money.format(Math.abs(net))}, limit ${money.format(maxLoss)}` })
  }

  const maxTrades = num(guardrails.maxTradesPerDay)
  if (maxTrades > 0 && list.length > maxTrades) {
    failures.push({ rule: RULE.TRADE_COUNT, message: `${list.length} trades, limit ${maxTrades}` })
  }

  const maxRisk = num(guardrails.maxRiskPerTrade)
  if (maxRisk > 0) {
    const worst = list.reduce((highest, trade) => Math.max(highest, getTradeRisk(trade) ?? 0), 0)
    if (worst > maxRisk) failures.push({ rule: RULE.RISK, message: `Risked ${money.format(worst)} on one trade, limit ${money.format(maxRisk)}` })
  }

  return { status: failures.length ? 'red' : 'green', tradeCount: list.length, failures }
}

const addDays = (date, days) => {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
  return next
}

/**
 * GitHub-style grid: `weeks` columns (Sunday first) ending with the week of `today`.
 * Cells after today are flagged `future` and are not drawn.
 */
export const buildHeatmap = (trades, guardrails, { weeks = 17, today = new Date(), currency = 'USD' } = {}) => {
  const byDay = new Map()
  for (const trade of Array.isArray(trades) ? trades : []) {
    if (trade.isDraft) continue
    const key = toDateKey(trade.date)
    if (!key) continue
    if (!byDay.has(key)) byDay.set(key, [])
    byDay.get(key).push(trade)
  }

  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const todayKey = dateKeyFromDate(todayDate)
  const start = addDays(todayDate, -todayDate.getDay() - (weeks - 1) * 7)
  const counts = { green: 0, red: 0, gray: 0 }
  const columns = []

  for (let week = 0; week < weeks; week += 1) {
    const column = []
    for (let day = 0; day < 7; day += 1) {
      const date = addDays(start, week * 7 + day)
      const dateKey = dateKeyFromDate(date)
      const future = dateKey > todayKey
      const result = future ? { status: 'gray', tradeCount: 0, failures: [] } : evaluateDay(byDay.get(dateKey), guardrails, currency)
      if (!future) counts[result.status] += 1
      column.push({ dateKey, future, ...result })
    }
    columns.push(column)
  }
  return { columns, counts, todayKey }
}
