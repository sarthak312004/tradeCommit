/* ------------------------------------------------------------------
 * Goals: what the Home page's goals panel shows.
 *
 * The server stores only the DEFINITION of a goal (type, target, period, optional journal). Progress is computed
 * here from trades, guardrails and plans that are already loaded, so it can never drift from the data.
 * The one exception is the trader's own goal (type "custom"): a title, an optional due date and repeat, ticked off
 * by hand. Its ticks (day keys, newest last) are stored with it and counted here.
 * GOAL_TYPES mirrors backend/src/utils/goalsConfig.js: keep the keys and limits in step.
 *
 * Pure functions only, unit tested with `node --test`.
 * ------------------------------------------------------------------ */
import { computeAnalytics, getClosedRecords, toDateKey } from './tradeMetrics.js'
import { evaluateDay, hasGuardrails } from './guardrails.js'
import { savedTrades, shiftKey, todayKey, tradesInRange, weekdayOfKey } from './homeStats.js'

export const GOAL_TYPES = {
  trades_logged: { kind: 'count', min: 1, max: 1000, journal: 'optional', label: 'Log trades', unit: 'trades' },
  journal_days: { kind: 'count', min: 1, max: 31, journal: 'optional', label: 'Journal on days', unit: 'days' },
  plans_written: { kind: 'count', min: 1, max: 100, journal: 'optional', label: 'Write plans', unit: 'plans' },
  clean_days: { kind: 'count', min: 1, max: 31, journal: 'required', label: 'Guardrail-clean days', unit: 'days' },
  max_trades_per_day: { kind: 'limit', min: 1, max: 1000, journal: 'required', label: 'Max trades per day', unit: 'trades' },
  win_rate: { kind: 'value', min: 1, max: 100, journal: 'required', label: 'Win rate', unit: '%' },
  expectancy_r: { kind: 'value', min: -10, max: 10, journal: 'required', label: 'Expectancy (R)', unit: 'R' },
  net_r: { kind: 'value', min: -10000, max: 10000, journal: 'required', label: 'Net R', unit: 'R' },
  net_pnl: { kind: 'value', min: -1_000_000_000_000, max: 1_000_000_000_000, journal: 'required', label: 'Net P&L', unit: 'money' },
  custom: { kind: 'check', min: 1, max: 100, journal: 'none', label: 'My own goal', unit: '' }
}

export const GOAL_TYPE_KEYS = Object.keys(GOAL_TYPES)
/** The goals that measure the journal by themselves (everything except the trader's own tick-off goal). */
export const METRIC_TYPE_KEYS = GOAL_TYPE_KEYS.filter((key) => key !== 'custom')
export const GOAL_PERIODS = ['week', 'month']
export const GOAL_REPEATS = ['none', 'daily', 'weekly', 'monthly']
export const REPEAT_LABEL = { none: 'No repeat', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' }
const REPEAT_UNIT = { daily: 'day', weekly: 'week', monthly: 'month' }

/** A win-rate or expectancy goal needs this many closed trades in the period before it says anything. */
export const MIN_GOAL_SAMPLE = 10

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Calendar week (Monday to Sunday) or calendar month containing `today`. */
export const periodRange = (period, today = todayKey()) => {
  if (period === 'week') {
    const offset = (weekdayOfKey(today) + 6) % 7 // Monday = 0
    const from = shiftKey(today, -offset)
    return { from, to: shiftKey(from, 6) }
  }
  const [year, month] = today.split('-').map(Number)
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const prefix = today.slice(0, 7)
  return { from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, '0')}` }
}

export const daysLeftInPeriod = (period, today = todayKey()) => {
  const { to } = periodRange(period, today)
  return Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000))
}

export const periodName = (period, today = todayKey()) => (period === 'week' ? 'This week' : MONTHS[Number(today.slice(5, 7)) - 1])

/* ------------------------- scope of a goal ----------------------- */

// A goal with a journal measures that journal (live or backtest). Without one it measures every LIVE journal:
// counts only, never money.
const goalJournals = (goal, journals) => {
  if (goal.journalId) return journals.filter((journal) => journal.id === goal.journalId)
  return journals.filter((journal) => journal.mode !== 'backtest')
}

const clamp01 = (value) => Math.min(1, Math.max(0, value))

const result = (fields) => ({ ratio: 0, done: false, state: 'progress', unavailable: null, current: 0, ...fields })

const unavailable = (goal, reason) => result({ target: goal.target, unavailable: reason, state: 'unavailable' })

/**
 * Progress of one goal for the current period.
 *   state  progress | done | clean | broken | waiting | unavailable
 *   ratio  0..1 for the bar
 *   current / target  numbers for display (the component formats them)
 */
export const computeGoalProgress = (goal, { journals, plansByJournal = {}, today = todayKey() }) => {
  const rule = GOAL_TYPES[goal.type]
  if (!rule) return customProgress({ ...goal, type: 'custom' }, today)
  if (goal.type === 'custom') return customProgress(goal, today)
  const scope = goalJournals(goal, journals)
  if (goal.journalId && scope.length === 0) return unavailable(goal, 'journal-missing')
  const range = periodRange(goal.period, today)
  const target = goal.target

  switch (goal.type) {
    case 'trades_logged': {
      const current = scope.reduce((total, journal) => total + tradesInRange(savedTrades(journal), range).length, 0)
      return result({ current, target, ratio: clamp01(current / target), done: current >= target, state: current >= target ? 'done' : 'progress' })
    }
    case 'journal_days':
    case 'plans_written': {
      const days = new Set()
      let plans = 0
      for (const journal of scope) {
        for (const trade of tradesInRange(savedTrades(journal), range)) days.add(toDateKey(trade.date))
        for (const plan of plansByJournal[journal.id] ?? []) {
          if (plan.syncState === 'saving' || !plan.date || plan.date < range.from || plan.date > range.to) continue
          plans += 1
          if (!plan.scope || plan.scope === 'day') days.add(plan.date)
        }
      }
      const current = goal.type === 'journal_days' ? days.size : plans
      return result({ current, target, ratio: clamp01(current / target), done: current >= target, state: current >= target ? 'done' : 'progress' })
    }
    case 'clean_days': {
      const journal = scope[0]
      if (!hasGuardrails(journal.guardrails)) return unavailable(goal, 'no-guardrails')
      const byDay = new Map()
      for (const trade of tradesInRange(savedTrades(journal), range)) {
        const key = toDateKey(trade.date)
        if (!byDay.has(key)) byDay.set(key, [])
        byDay.get(key).push(trade)
      }
      let current = 0
      for (const trades of byDay.values()) if (evaluateDay(trades, journal.guardrails, journal.currency).status === 'green') current += 1
      return result({ current, target, ratio: clamp01(current / target), done: current >= target, state: current >= target ? 'done' : 'progress' })
    }
    case 'max_trades_per_day': {
      const journal = scope[0]
      const perDay = new Map()
      for (const trade of tradesInRange(savedTrades(journal), range)) perDay.set(toDateKey(trade.date), (perDay.get(toDateKey(trade.date)) ?? 0) + 1)
      const over = [...perDay.values()].filter((count) => count > target).length
      return result({ current: over, target, ratio: over === 0 ? 1 : 0, done: over === 0, state: over === 0 ? 'clean' : 'broken', daysOver: over })
    }
    case 'win_rate':
    case 'expectancy_r': {
      const trades = tradesInRange(savedTrades(scope[0]), range)
      const analytics = computeAnalytics(trades)
      const sample = goal.type === 'win_rate' ? analytics.closedTrades : analytics.rSample
      if (sample < MIN_GOAL_SAMPLE) return result({ current: null, target, state: 'waiting', sample, needed: MIN_GOAL_SAMPLE })
      const current = goal.type === 'win_rate' ? analytics.winRate * 100 : analytics.expectancyR
      const done = current >= target
      const ratio = target > 0 ? clamp01(current / target) : done ? 1 : 0
      return result({ current, target, ratio, done, state: done ? 'done' : 'progress', sample })
    }
    case 'net_r':
    case 'net_pnl': {
      const records = getClosedRecords(tradesInRange(savedTrades(scope[0]), range))
      const current = records.reduce((total, record) => total + (goal.type === 'net_r' ? record.r ?? 0 : record.pnl), 0)
      // a negative target is a loss cap: stay above it
      if (target < 0) return result({ current, target, ratio: current >= target ? 1 : 0, done: current >= target, state: current >= target ? 'clean' : 'broken' })
      return result({ current, target, ratio: clamp01(current / target), done: current >= target, state: current >= target ? 'done' : 'progress' })
    }
    default:
      return unavailable(goal, 'unknown')
  }
}

/* ------------------------- own goals (ticked by hand) ------------------------ */

/** The day / Monday-to-Sunday week / calendar month containing `key`, or null for a goal that does not repeat. */
export const repeatRange = (repeat, key = todayKey()) => {
  if (repeat === 'daily') return { from: key, to: key }
  if (repeat === 'weekly' || repeat === 'monthly') return periodRange(repeat === 'weekly' ? 'week' : 'month', key)
  return null
}

export const countInRange = (completions, range) => (range ? completions.filter((key) => key >= range.from && key <= range.to).length : completions.length)

const previousRange = (repeat, range) => repeatRange(repeat, shiftKey(range.from, -1))

/** Consecutive finished days / weeks / months, ending now (a period still in progress does not break it). */
export const streakOf = (goal, today = todayKey()) => {
  const repeat = goal.repeat ?? 'none'
  if (repeat === 'none') return 0
  const ticks = goal.completions ?? []
  let range = repeatRange(repeat, today)
  let streak = countInRange(ticks, range) >= goal.target ? 1 : 0
  for (let step = 0; step < 400; step += 1) {
    range = previousRange(repeat, range)
    if (countInRange(ticks, range) < goal.target) break
    streak += 1
  }
  return streak
}

/** How many times this goal has been finished (a one-off once, a repeating goal once per finished period). Each is one star. */
export const finishedCount = (goal) => {
  const ticks = goal.completions ?? []
  const repeat = goal.repeat ?? 'none'
  if (repeat === 'none') return ticks.length >= goal.target ? 1 : 0
  const perPeriod = new Map()
  for (const key of ticks) {
    const from = repeatRange(repeat, key).from
    perPeriod.set(from, (perPeriod.get(from) ?? 0) + 1)
  }
  return [...perPeriod.values()].filter((count) => count >= goal.target).length
}

export const starsEarned = (goals) => goals.filter((goal) => goal.type === 'custom').reduce((total, goal) => total + finishedCount(goal), 0)

const dayDiff = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000)

/** Where an own goal stands today: ticks so far in its current period, whether it is done, overdue, or has ended. */
export const customProgress = (goal, today = todayKey()) => {
  const repeat = goal.repeat ?? 'none'
  const count = countInRange(goal.completions ?? [], repeatRange(repeat, today))
  const done = count >= goal.target
  const hasDue = Boolean(goal.dueDate)
  const ended = repeat !== 'none' && hasDue && goal.dueDate < today
  const overdue = repeat === 'none' && !done && hasDue && goal.dueDate < today
  return result({
    current: count,
    target: goal.target,
    ratio: clamp01(count / goal.target),
    done,
    state: done ? 'done' : 'progress',
    ended,
    overdue,
    daysUntilDue: hasDue ? dayDiff(today, goal.dueDate) : null,
    streak: streakOf(goal, today)
  })
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Today", "Tomorrow", "Fri" (within the next week), otherwise "25 Dec" (with the year when it is not this one). */
export const formatDueDate = (key, today = todayKey()) => {
  if (!key) return ''
  const diff = dayDiff(today, key)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff > 1 && diff < 7) return WEEKDAYS[weekdayOfKey(key)]
  const [year, month, day] = key.split('-').map(Number)
  return `${day} ${SHORT_MONTHS[month - 1]}${year === Number(today.slice(0, 4)) ? '' : ` ${year}`}`
}

/** "3 times a week", "every day", "once". Used in the small line under an own goal. */
export const describeRepeat = (goal) => {
  const repeat = goal.repeat ?? 'none'
  if (repeat === 'none') return goal.target > 1 ? `${goal.target} times` : ''
  const unit = REPEAT_UNIT[repeat]
  if (goal.target > 1) return `${goal.target} times a ${unit}`
  return repeat === 'daily' ? 'Every day' : `Every ${unit}`
}

/* ------------------------------ wording -------------------------- */

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The goal's own title, or a plain sentence built from its definition. `formatMoney(value)` renders an amount. */
export const describeGoal = (goal, formatMoney = (value) => String(value)) => {
  if (goal.title) return goal.title
  const target = goal.target
  switch (goal.type) {
    case 'trades_logged': return `Log ${plural(target, 'trade')}`
    case 'journal_days': return `Journal on ${plural(target, 'day')}`
    case 'plans_written': return `Write ${plural(target, 'plan')}`
    case 'clean_days': return `${plural(target, 'guardrail-clean day')}`
    case 'max_trades_per_day': return `No more than ${plural(target, 'trade')} a day`
    case 'win_rate': return `Win rate of ${target}% or better`
    case 'expectancy_r': return `Expectancy of ${target > 0 ? '+' : ''}${target}R or better`
    case 'net_r': return target < 0 ? `Stay above ${target}R` : `Net +${target}R`
    case 'net_pnl': return target < 0 ? `Stay above ${formatMoney(target)}` : `Net ${formatMoney(target, { signed: true })}`
    default: return 'Goal'
  }
}

/** { done, total, onTrack } for the panel header. A clean limit goal counts as done, like a ticked checklist item. */
export const summariseGoals = (progressList) => ({
  total: progressList.length,
  done: progressList.filter((progress) => progress.state === 'done' || progress.state === 'clean').length,
  overall: progressList.length ? progressList.reduce((total, progress) => total + (progress.unavailable ? 0 : progress.ratio), 0) / progressList.length : 0
})
