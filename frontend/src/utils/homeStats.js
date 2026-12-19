/* ------------------------------------------------------------------
 * Home page statistics: pure functions only (no React, no I/O), unit tested with `node --test`.
 *
 * Everything is derived on the client from the journals the app has already loaded, the same way the Analysis tab
 * works, so the Home page needs no API of its own.
 *
 * Rules this file keeps (they follow the product rules in AGENTS.md):
 *  - Live and backtest never mix. A scope is one journal, all live journals, or all backtest journals.
 *  - Journals can use different currencies and there is no FX source, so nothing is ever SUMMED across journals.
 *    "All" draws one line per journal, each in its own units.
 *  - A "journaled day" counts live journals only (a trade on that day, or a daily plan), so a bulk backtest import
 *    can never inflate the streak.
 *  - Open and incomplete trades never count towards P&L (getClosedRecords decides what a closed trade is).
 * ------------------------------------------------------------------ */
import { computeAnalytics, dateKeyFromDate, getClosedRecords, isOpenTrade, toDateKey } from './tradeMetrics.js'
import { evaluateDay, hasGuardrails, isStopValid } from './guardrails.js'
import {
  MIN_GROUP_SAMPLE,
  addDaysToKey,
  bySetup,
  byStrategy,
  byInstrument,
  dayOfWeek,
  detectFieldRoles,
  diffDays,
  discoverFields
} from './tradeBreakdowns.js'

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

/* ----------------------------- dates ----------------------------- */

export const shiftKey = addDaysToKey

const keyToUtc = (key) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '')
  return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null
}

/** 0 = Sunday ... 6 = Saturday, for a YYYY-MM-DD calendar day (no timezone shift). */
export const weekdayOfKey = (key) => {
  const time = keyToUtc(key)
  return time === null ? null : new Date(time).getUTCDay()
}

export const isWeekdayKey = (key) => {
  const day = weekdayOfKey(key)
  return day !== null && day >= 1 && day <= 5
}

export const todayKey = (now = new Date()) => dateKeyFromDate(now)

/* ------------------------ saved trades --------------------------- */

/** Trades that exist on the server or are being saved. Drafts and failed saves are not part of anyone's history. */
export const savedTrades = (journal) =>
  (journal?.trades ?? []).filter((trade) => trade && !trade.isDraft && trade.syncState !== 'failed')

const inRange = (key, from, to) => Boolean(key) && (!from || key >= from) && (!to || key <= to)

export const tradesInRange = (trades, { from = '', to = '' } = {}) =>
  trades.filter((trade) => inRange(toDateKey(trade.date), from, to))

/* ------------------------------ streak --------------------------- */

/**
 * Days the trader showed up: a trade on that date in a LIVE journal, or a daily plan in a live journal.
 * Trades store a date only, so logging yesterday's trade today repairs yesterday.
 */
export const collectJournaledDays = (journals, plansByJournal = {}) => {
  const days = new Set()
  for (const journal of journals ?? []) {
    if (journal.mode === 'backtest') continue
    for (const trade of savedTrades(journal)) {
      const key = toDateKey(trade.date)
      if (key) days.add(key)
    }
    for (const plan of plansByJournal[journal.id] ?? []) {
      if (plan?.scope && plan.scope !== 'day') continue
      if (plan?.syncState === 'saving') continue
      if (DAY_KEY.test(plan?.date ?? '')) days.add(plan.date)
    }
  }
  return days
}

const MAX_STREAK_LOOKBACK_DAYS = 3660

/**
 * Current and best run of journaled days.
 *  - weekdaysOnly: Saturdays and Sundays are skipped entirely (they neither count nor break a run).
 *  - Today never breaks the streak: until you journal it, the run through yesterday is still alive.
 */
export const computeStreak = (dayKeys, { weekdaysOnly = false, today = todayKey() } = {}) => {
  const counts = (key) => !weekdaysOnly || isWeekdayKey(key)
  const earliest = shiftKey(today, -MAX_STREAK_LOOKBACK_DAYS)
  const days = new Set([...(dayKeys ?? [])].filter((key) => DAY_KEY.test(key ?? '') && key <= today && key >= earliest && counts(key)))
  const todayCounts = counts(today)
  const todayDone = days.has(today)
  if (days.size === 0) return { current: 0, best: 0, todayDone: false, todayCounts, total: 0, lastDay: null, previousStreaks: [] }

  const sorted = [...days].sort()
  let run = 0
  let best = 0
  let runStart = null
  let runEnd = null
  const previousStreaks = []
  for (let key = sorted[0]; key <= today; key = shiftKey(key, 1)) {
    if (!counts(key)) continue
    if (days.has(key)) {
      run += 1
      if (run === 1) runStart = key
      runEnd = key
      if (run > best) best = run
    } else if (key !== today) {
      if (run > 0) previousStreaks.push({ from: runStart, to: runEnd, days: run })
      run = 0 // a missed day; today is not over yet, so it only breaks the run once it has passed
      runStart = null
      runEnd = null
    }
  }
  return { current: run, best, todayDone, todayCounts, total: days.size, lastDay: sorted[sorted.length - 1], previousStreaks: previousStreaks.reverse() }
}

export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100, 180, 365]

/** The next milestone above the current streak, or null past the last one. */
export const nextMilestone = (current) => {
  const target = STREAK_MILESTONES.find((value) => value > current)
  if (!target) return null
  const previous = [...STREAK_MILESTONES].reverse().find((value) => value <= current) ?? 0
  return { target, previous, remaining: target - current, ratio: (current - previous) / (target - previous) }
}

/** Rough "about N weeks" for the days left to a milestone. */
export const weeksToGo = (remaining, weekdaysOnly) => {
  const perWeek = weekdaysOnly ? 5 : 7
  return Math.round((remaining / perWeek) * 2) / 2
}

/* ------------------------------ ranges --------------------------- */

export const HOME_RANGES = [
  { id: '1w', label: '1W', days: 7 },
  { id: '1m', label: '1M', days: 30 },
  { id: '3m', label: '3M', days: 90 },
  { id: 'ytd', label: 'YTD', days: null },
  { id: 'all', label: 'All', days: null }
]

export const resolveHomeRange = (id, today = todayKey()) => {
  const preset = HOME_RANGES.find((item) => item.id === id) ?? HOME_RANGES[2]
  if (preset.id === 'all') return { id: preset.id, from: '', to: today }
  if (preset.id === 'ytd') return { id: preset.id, from: `${today.slice(0, 4)}-01-01`, to: today }
  return { id: preset.id, from: shiftKey(today, -(preset.days - 1)), to: today }
}

/** True when a range reaches back further than the plan's analytics window (`maxDays` null = unlimited). */
export const rangeExceedsLimit = (range, maxDays, today = todayKey()) => {
  if (!Number.isInteger(maxDays) || maxDays < 1) return false
  if (!range.from) return true
  const span = diffDays(range.from, range.to || today)
  return span === null ? true : span + 1 > maxDays
}

/** Pulls the start of a range forward so it never reaches further back than `maxDays`. */
export const clampRangeToLimit = (range, maxDays, today = todayKey()) => {
  if (!rangeExceedsLimit(range, maxDays, today)) return range
  return { ...range, from: shiftKey(range.to || today, -(maxDays - 1)) }
}

const DAYS_OF_RANGE_LABEL = { '1w': 'this week', '1m': 'this month', '3m': 'in 3 months', ytd: 'this year', all: 'overall' }
export const rangePhrase = (id) => DAYS_OF_RANGE_LABEL[id] ?? ''

/* ----------------------------- scopes ---------------------------- */

export const SCOPE_ALL_LIVE = 'all-live'
export const SCOPE_ALL_BACKTEST = 'all-backtest'

const isLive = (journal) => journal.mode !== 'backtest'

/** What the journal picker offers. "All" entries never mix modes and are available whenever that mode has journals. */
export const buildScopeOptions = (journals) => {
  const live = journals.filter(isLive)
  const backtest = journals.filter((journal) => !isLive(journal))
  const options = []
  if (live.length > 1) options.push({ id: SCOPE_ALL_LIVE, label: 'All live journals', mode: 'live' })
  if (backtest.length > 0) options.push({ id: SCOPE_ALL_BACKTEST, label: 'All backtest journals', mode: 'backtest' })
  for (const journal of journals) options.push({ id: journal.id, label: journal.name, mode: isLive(journal) ? 'live' : 'backtest' })
  return options
}

export const resolveScope = (scopeId, journals) => {
  if (scopeId === SCOPE_ALL_LIVE) return journals.filter(isLive)
  if (scopeId === SCOPE_ALL_BACKTEST) return journals.filter((journal) => !isLive(journal))
  const match = journals.find((journal) => journal.id === scopeId)
  return match ? [match] : []
}

export const defaultScope = (journals) => {
  const live = journals.filter(isLive)
  const backtest = journals.filter((journal) => !isLive(journal))
  if (live.length > 1) return SCOPE_ALL_LIVE
  if (live.length === 1) return live[0].id
  if (backtest.length > 0) return SCOPE_ALL_BACKTEST
  return null
}

/** A saved scope id only counts while it still exists (a journal can be deleted, or a mode can drop to 1 journal). */
export const validScope = (scopeId, journals) =>
  buildScopeOptions(journals).some((option) => option.id === scopeId) ? scopeId : defaultScope(journals)

export const currenciesOf = (journals) => [...new Set(journals.map((journal) => journal.currency))]

/**
 * Display modes for the equity curve.
 *  native  money in the journal's currency (only when every journal in scope shares one currency)
 *  r       R multiples, currency free
 *  pct     return on the journal's starting balance
 */
export const EQUITY_MODES = ['native', 'r', 'pct']

export const availableModes = (journals) => {
  const mixedCurrency = currenciesOf(journals).length > 1
  return {
    native: mixedCurrency ? { enabled: false, reason: 'These journals use different currencies. Switch to R or %.' } : { enabled: true },
    r: { enabled: true },
    pct: { enabled: true }
  }
}

/* ------------------------- equity series ------------------------- */

const valueAtOrBefore = (points, key) => {
  let value = 0
  for (const point of points) {
    if (point.label <= key) value = point.value
    else break
  }
  return value
}

/**
 * One journal's cumulative result inside a range, one point per trading day.
 * The line starts at 0 the day before the first trade in range and runs flat up to `range.to`.
 * Units depend on `mode`: native = currency, r = R multiples, pct = % of the journal's starting balance.
 */
export const buildEquitySeries = (journal, { range, mode = 'native', today = todayKey() } = {}) => {
  const balance = Number(journal.startingBalance)
  const base = { id: journal.id, label: journal.name, currency: journal.currency, journalMode: journal.mode, mode }
  if (mode === 'pct' && !(balance > 0)) return { ...base, unavailable: 'balance', points: [], total: 0, count: 0 }

  const trades = tradesInRange(savedTrades(journal), range)
  const closed = getClosedRecords(trades)
  const valueOf = (record) => (mode === 'r' ? record.r : mode === 'pct' ? (record.pnl / balance) * 100 : record.pnl)
  const records = closed.map((record) => ({ record, value: valueOf(record) })).filter((item) => item.value !== null)
  const skipped = closed.length - records.length // R mode: closed trades without a usable stop loss

  const endKey = range.to && range.to < today ? range.to : today
  const days = []
  let running = 0
  let peak = 0
  let maxDrawdown = 0
  for (const { record, value } of records) {
    running += value
    peak = Math.max(peak, running)
    maxDrawdown = Math.max(maxDrawdown, peak - running)
    const last = days[days.length - 1]
    if (last && last.label === record.dateKey) {
      last.value = running
      last.dayValue += value
      last.trades += 1
    } else {
      days.push({ label: record.dateKey, value: running, dayValue: value, trades: 1 })
    }
  }

  const points = []
  if (days.length > 0) {
    const first = days[0].label
    const startKey = range.from && range.from < first ? range.from : shiftKey(first, -1)
    points.push({ label: startKey, value: 0, dayValue: 0, trades: 0, start: true })
    points.push(...days)
    const last = days[days.length - 1]
    if (last.label < endKey) points.push({ label: endKey, value: last.value, dayValue: 0, trades: 0, tail: true })
  }

  const best = days.reduce((top, day) => (top === null || day.dayValue > top.dayValue ? day : top), null)
  const analytics = computeAnalytics(trades)
  const weekAgo = shiftKey(endKey, -7)

  return {
    ...base,
    points,
    total: running,
    count: records.length,
    skipped,
    weekDelta: points.length ? running - valueAtOrBefore(points, weekAgo) : 0,
    bestDay: best && best.dayValue > 0 ? { key: best.label, value: best.dayValue } : null,
    maxDrawdown,
    winRate: analytics.winRate,
    profitFactor: analytics.profitFactor,
    expectancyR: analytics.expectancyR,
    rSample: analytics.rSample,
    closedTrades: analytics.closedTrades,
    netPnl: analytics.netPnl,
    firstKey: points[0]?.label ?? null,
    endKey
  }
}

/** One series per journal in scope. Never summed. Journals that cannot be drawn in this mode are listed in `unavailable`. */
export const buildScopeSeries = (journals, { range, mode, today = todayKey() }) => {
  const series = journals.map((journal) => buildEquitySeries(journal, { range, mode, today }))
  return {
    series: series.filter((item) => !item.unavailable),
    unavailable: series.filter((item) => item.unavailable).map((item) => ({ id: item.id, label: item.label, reason: item.unavailable }))
  }
}

/* --------------------------- guardrail days ---------------------- */

const groupByDay = (trades) => {
  const byDay = new Map()
  for (const trade of trades) {
    const key = toDateKey(trade.date)
    if (!key) continue
    if (!byDay.has(key)) byDay.set(key, [])
    byDay.get(key).push(trade)
  }
  return byDay
}

/** { green, red, gray } trading days in a range, scored by the SAME rules as the sidebar heatmap (guardrails.js). */
export const guardrailDayCounts = (journal, { from = '', to = '' } = {}) => {
  const counts = { green: 0, red: 0, gray: 0 }
  if (!hasGuardrails(journal?.guardrails)) return { ...counts, configured: false }
  for (const [key, trades] of groupByDay(savedTrades(journal))) {
    if (!inRange(key, from, to)) continue
    counts[evaluateDay(trades, journal.guardrails, journal.currency).status] += 1
  }
  return { ...counts, configured: true }
}

/** Share of traded days where every active rule held (null without guardrails or trading days). */
export const ruleAdherence = (counts) => {
  const total = counts.green + counts.red
  return counts.configured && total > 0 ? counts.green / total : null
}

/* ------------------------------ insights ------------------------- */

export const INSIGHT_WINDOW_DAYS = 60
const MIN_INSIGHT_TRADES = 10
const R_COVERAGE = 0.7

// R when most of the trades carry a stop loss (so R is meaningful), money otherwise
const prefersR = (closed) => closed.length > 0 && closed.filter((record) => record.r !== null).length / closed.length >= R_COVERAGE

const rowTotal = (row, unit) => (unit === 'r' ? (row.avgR ?? 0) * (row.rSample ?? 0) : row.netPnl)

/**
 * "Noticed in your data": a few plain observations from one journal, computed locally (no AI call, no quota).
 * Groups below MIN_GROUP_SAMPLE closed trades are never reported. Each insight is structured data;
 * insightText() turns it into a sentence once the caller knows how to format money.
 */
export const buildInsights = (journal, { today = todayKey() } = {}) => {
  if (!journal) return []
  const from = shiftKey(today, -(INSIGHT_WINDOW_DAYS - 1))
  const trades = tradesInRange(savedTrades(journal), { from, to: today })
  const closed = getClosedRecords(trades)
  const insights = []

  const monthFrom = shiftKey(today, -29)
  const guardrails = guardrailDayCounts(journal, { from: monthFrom, to: today })
  if (guardrails.configured && guardrails.red > 0) {
    const tradedDays = guardrails.green + guardrails.red
    insights.push({
      id: 'rule-breaks',
      kind: 'rule-breaks',
      count: guardrails.red,
      days: tradedDays,
      goal: { type: 'clean_days', target: Math.min(20, Math.max(3, tradedDays)), period: 'month', journalId: journal.id }
    })
  }

  if (closed.length >= MIN_INSIGHT_TRADES) {
    const unit = prefersR(closed) ? 'r' : 'money'

    const weekdayRows = dayOfWeek(closed).rows.filter((row) => row.count >= MIN_GROUP_SAMPLE)
    const worstDay = weekdayRows.reduce((worst, row) => (worst === null || rowTotal(row, unit) < rowTotal(worst, unit) ? row : worst), null)
    if (worstDay && rowTotal(worstDay, unit) < 0 && weekdayRows.length > 1) {
      insights.push({ id: 'weekday', kind: 'weekday', subject: worstDay.label, count: worstDay.count, value: rowTotal(worstDay, unit), unit })
    }

    const instrumentRows = byInstrument(closed).rows.filter((row) => row.count >= MIN_GROUP_SAMPLE)
    const worstInstrument = instrumentRows.reduce((worst, row) => (worst === null || rowTotal(row, unit) < rowTotal(worst, unit) ? row : worst), null)
    if (worstInstrument && rowTotal(worstInstrument, unit) < 0 && instrumentRows.length > 1) {
      insights.push({ id: 'instrument', kind: 'instrument', subject: worstInstrument.label, count: worstInstrument.count, value: rowTotal(worstInstrument, unit), unit })
    }
  }
  return insights
}

const FULL_WEEKDAY = { Mon: 'Mondays', Tue: 'Tuesdays', Wed: 'Wednesdays', Thu: 'Thursdays', Fri: 'Fridays', Sat: 'Saturdays', Sun: 'Sundays' }

/** One sentence per insight. `formatValue(value, unit)` renders "-2.4R" or a money amount. */
export const insightText = (insight, formatValue) => {
  switch (insight.kind) {
    case 'rule-breaks':
      return `You broke a guardrail on ${insight.count} of your last ${insight.days} trading days.`
    case 'weekday':
      return `${FULL_WEEKDAY[insight.subject] ?? insight.subject} are costing you ${formatValue(Math.abs(insight.value), insight.unit)} over ${insight.count} trades.`
    case 'instrument':
      return `${insight.subject} is costing you ${formatValue(Math.abs(insight.value), insight.unit)} over ${insight.count} trades.`
    default:
      return ''
  }
}

/* --------------------------- personal bests ---------------------- */

const monthIndexOf = (key) => Number(key.slice(5, 7)) - 1

/** Best calendar month, in the display unit (native money, R, or % of starting balance). */
export const bestMonth = (journal, mode = 'native') => {
  const balance = Number(journal.startingBalance)
  const closed = getClosedRecords(savedTrades(journal))
  const months = new Map()
  for (const record of closed) {
    if (!record.dateKey) continue
    const value = mode === 'r' ? record.r : mode === 'pct' ? (balance > 0 ? (record.pnl / balance) * 100 : null) : record.pnl
    if (value === null) continue
    const key = record.dateKey.slice(0, 7)
    months.set(key, (months.get(key) ?? 0) + value)
  }
  let top = null
  for (const [key, value] of months) if (top === null || value > top.value) top = { key, value, month: monthIndexOf(key) }
  return top && top.value > 0 ? top : null
}

/** Best strategy or setup by win rate (needs a labelled property); falls back to the best instrument. */
export const bestSetup = (journal) => {
  const trades = savedTrades(journal)
  const closed = getClosedRecords(trades)
  if (closed.length < MIN_GROUP_SAMPLE) return null
  const roles = detectFieldRoles(discoverFields(trades))
  const candidates = [
    { kind: 'strategy', rows: byStrategy(closed, roles).rows },
    { kind: 'setup', rows: bySetup(closed, roles).rows },
    { kind: 'instrument', rows: byInstrument(closed).rows }
  ]
  for (const { kind, rows } of candidates) {
    const eligible = rows.filter((row) => row.count >= MIN_GROUP_SAMPLE && row.label !== 'No strategy' && row.label !== 'No setup' && row.winRate !== null)
    if (eligible.length === 0) continue
    const top = eligible.reduce((a, b) => (b.winRate > a.winRate || (b.winRate === a.winRate && b.netPnl > a.netPnl) ? b : a))
    return { kind, label: top.label, winRate: top.winRate, count: top.count }
  }
  return null
}

/* ------------------------------ attention ------------------------ */

/** What needs the trader's eye right now, across every journal (counts only, nothing is summed). */
export const computeAttention = (journals) => {
  let failedSaves = 0
  let openTrades = 0
  let openWithoutStop = 0
  for (const journal of journals ?? []) {
    for (const trade of journal.trades ?? []) {
      if (trade.isDraft) continue
      if (trade.syncState === 'failed') {
        failedSaves += 1
        continue
      }
      if (journal.mode === 'backtest' || !isOpenTrade(trade)) continue
      openTrades += 1
      if (!isStopValid(trade)) openWithoutStop += 1
    }
  }
  return { failedSaves, openTrades, openWithoutStop, readOnlyJournals: (journals ?? []).filter((journal) => journal.readOnly).length }
}

/* ------------------------------ greeting ------------------------- */

export const greetingFor = (hour) => (hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')

export const firstNameOf = (profile) => {
  const full = String(profile?.fullname ?? '').trim()
  if (full) return full.split(/\s+/)[0]
  return String(profile?.username ?? '').trim()
}
