import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SCOPE_ALL_BACKTEST,
  SCOPE_ALL_LIVE,
  availableModes,
  bestMonth,
  bestSetup,
  buildEquitySeries,
  buildInsights,
  buildScopeOptions,
  buildScopeSeries,
  clampRangeToLimit,
  collectJournaledDays,
  computeAttention,
  computeStreak,
  defaultScope,
  firstNameOf,
  greetingFor,
  guardrailDayCounts,
  insightText,
  nextMilestone,
  rangeExceedsLimit,
  resolveHomeRange,
  resolveScope,
  ruleAdherence,
  validScope,
  weeksToGo
} from './homeStats.js'

const TODAY = '2026-12-19' // a Saturday

let counter = 0
const trade = (date, entry, exit, extra = {}) => ({
  id: `t${(counter += 1)}`, date, entry, exit, entryPrice: entry, exitPrice: exit, quantity: 1, direction: 'Long', stopLoss: entry - 5, createdAt: `${date}T10:00:00Z`, ...extra
})
const journal = (id, trades, extra = {}) => ({ id, name: id, mode: 'live', currency: 'USD', trades, ...extra })

/* ------------------------------ streak ------------------------------ */

test('a streak counts consecutive days and stays alive until today is over', () => {
  const days = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']
  const streak = computeStreak(days, { today: TODAY })
  assert.equal(streak.current, 4) // today (Saturday) not journaled yet: still alive
  assert.equal(streak.todayDone, false)
  assert.equal(computeStreak([...days, TODAY], { today: TODAY }).current, 5)
})

test('a missed day that has passed breaks the streak but not the best', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-17', '2026-12-18']
  const streak = computeStreak(days, { today: TODAY })
  assert.equal(streak.current, 2)
  assert.equal(streak.best, 4)
  assert.deepEqual(streak.previousStreaks, [{ from: '2026-12-01', to: '2026-12-04', days: 4 }])
})

test('yesterday missing means the streak is over, today alone starts a new one', () => {
  assert.equal(computeStreak(['2026-12-10', '2026-12-11'], { today: TODAY }).current, 0)
  assert.equal(computeStreak(['2026-12-10', TODAY], { today: TODAY }).current, 1)
})

test('weekdays-only skips weekends without breaking the run', () => {
  // Thu 17, Fri 18, then the weekend (19 Sat today), earlier Wed 16 and Tue 15
  const days = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']
  assert.equal(computeStreak(days, { today: TODAY, weekdaysOnly: true }).current, 4)
  // Mon 14 missing breaks it in 7-day mode and in weekday mode alike
  const gap = ['2026-12-11', '2026-12-15', '2026-12-16']
  assert.equal(computeStreak(gap, { today: '2026-12-16', weekdaysOnly: true }).current, 2)
  // Fri 11 -> Mon 14 is continuous in weekday mode only when Mon 14 is journaled
  const bridge = ['2026-12-11', '2026-12-14']
  assert.equal(computeStreak(bridge, { today: '2026-12-14', weekdaysOnly: true }).current, 2)
  assert.equal(computeStreak(bridge, { today: '2026-12-14' }).current, 1)
})

test('weekend journaling is ignored in weekdays-only mode and counted otherwise', () => {
  const days = ['2026-12-18', '2026-12-19']
  assert.equal(computeStreak(days, { today: TODAY, weekdaysOnly: true }).current, 1)
  assert.equal(computeStreak(days, { today: TODAY }).current, 2)
  assert.equal(computeStreak(days, { today: TODAY, weekdaysOnly: true }).todayCounts, false)
})

test('empty and invalid input is safe, and future days are ignored', () => {
  assert.deepEqual(computeStreak([], { today: TODAY }), { current: 0, best: 0, todayDone: false, todayCounts: true, total: 0, lastDay: null, previousStreaks: [] })
  assert.equal(computeStreak(['nope', null, '2027-01-01'], { today: TODAY }).total, 0)
})

test('milestones: next target, progress and the weeks left', () => {
  assert.deepEqual(nextMilestone(12), { target: 14, previous: 7, remaining: 2, ratio: 5 / 7 })
  assert.equal(nextMilestone(0).target, 3)
  assert.equal(nextMilestone(400), null)
  assert.equal(weeksToGo(18, true), 3.5)
  assert.equal(weeksToGo(14, false), 2)
})

/* --------------------------- journaled days ------------------------- */

test('journaled days use live journals only: trades and daily plans, never backtests', () => {
  const live = journal('live', [trade('2026-12-10', 10, 11), trade('2026-12-11', 10, 11, { isDraft: true }), trade('2026-12-12', 10, 11, { syncState: 'failed' })])
  const backtest = journal('bt', [trade('2026-11-01', 10, 11)], { mode: 'backtest' })
  const plans = { live: [{ date: '2026-12-14', scope: 'day' }, { date: '2026-12-15', scope: 'week' }, { date: '2026-12-16', syncState: 'saving' }], bt: [{ date: '2026-11-02' }] }
  assert.deepEqual([...collectJournaledDays([live, backtest], plans)].sort(), ['2026-12-10', '2026-12-14'])
})

/* ------------------------------- ranges ----------------------------- */

test('range presets resolve against today', () => {
  assert.deepEqual(resolveHomeRange('1w', TODAY), { id: '1w', from: '2026-12-13', to: TODAY })
  assert.deepEqual(resolveHomeRange('1m', TODAY), { id: '1m', from: '2026-11-20', to: TODAY })
  assert.deepEqual(resolveHomeRange('ytd', TODAY), { id: 'ytd', from: '2026-01-01', to: TODAY })
  assert.deepEqual(resolveHomeRange('all', TODAY), { id: 'all', from: '', to: TODAY })
  assert.equal(resolveHomeRange('bogus', TODAY).id, '3m')
})

test('the free plan window (30 days) locks 3M, YTD and All but not 1W or 1M', () => {
  for (const [id, locked] of [['1w', false], ['1m', false], ['3m', true], ['ytd', true], ['all', true]]) {
    assert.equal(rangeExceedsLimit(resolveHomeRange(id, TODAY), 30, TODAY), locked, id)
  }
  assert.equal(rangeExceedsLimit(resolveHomeRange('all', TODAY), null, TODAY), false) // Pro: unlimited
  assert.deepEqual(clampRangeToLimit(resolveHomeRange('all', TODAY), 30, TODAY), { id: 'all', from: '2026-11-20', to: TODAY })
})

/* ------------------------------- scopes ----------------------------- */

test('scope options never mix live and backtest, with an all-backtest option for backtest journals', () => {
  const a = journal('a', [])
  const b = journal('b', [])
  const bt = journal('bt', [], { mode: 'backtest' })
  assert.deepEqual(buildScopeOptions([a]).map((o) => o.id), ['a'])
  assert.deepEqual(buildScopeOptions([a, b, bt]).map((o) => o.id), [SCOPE_ALL_LIVE, SCOPE_ALL_BACKTEST, 'a', 'b', 'bt'])
  assert.deepEqual(buildScopeOptions([bt]).map((o) => o.id), [SCOPE_ALL_BACKTEST, 'bt'])
  assert.deepEqual(resolveScope(SCOPE_ALL_LIVE, [a, b, bt]).map((j) => j.id), ['a', 'b'])
  assert.deepEqual(resolveScope(SCOPE_ALL_BACKTEST, [a, bt]).map((j) => j.id), ['bt']) // never contains a live journal
  assert.deepEqual(resolveScope('bt', [a, bt]).map((j) => j.id), ['bt'])
  assert.equal(defaultScope([a, b, bt]), SCOPE_ALL_LIVE)
  assert.equal(defaultScope([bt, a]), 'a')
  assert.equal(defaultScope([bt]), SCOPE_ALL_BACKTEST)
  assert.equal(defaultScope([]), null)
  assert.equal(validScope('deleted', [a, bt]), 'a')
  assert.equal(validScope(SCOPE_ALL_LIVE, [a]), 'a')
})

test('native money is only offered when every journal shares a currency', () => {
  assert.equal(availableModes([journal('a', []), journal('b', [])]).native.enabled, true)
  const mixed = availableModes([journal('a', []), journal('b', [], { currency: 'INR' })])
  assert.equal(mixed.native.enabled, false)
  assert.equal(mixed.r.enabled, true)
})

/* --------------------------- equity series -------------------------- */

const RANGE_ALL = { from: '', to: TODAY }

test('equity series: cumulative per day, starting at 0 the day before the first trade, flat to today', () => {
  const j = journal('a', [trade('2026-12-10', 100, 110), trade('2026-12-10', 100, 95), trade('2026-12-14', 100, 120)])
  const series = buildEquitySeries(j, { range: RANGE_ALL, mode: 'native', today: TODAY })
  assert.deepEqual(series.points.map((p) => [p.label, p.value]), [['2026-12-09', 0], ['2026-12-10', 5], ['2026-12-14', 25], [TODAY, 25]])
  assert.equal(series.total, 25)
  assert.equal(series.count, 3)
  assert.equal(series.bestDay.key, '2026-12-14')
  assert.equal(series.weekDelta, 20) // from 5 (Dec 12) to 25
  assert.equal(series.maxDrawdown, 5)
})

test('open, draft and failed trades never reach the curve', () => {
  const j = journal('a', [trade('2026-12-10', 100, 110), trade('2026-12-11', 100, ''), trade('2026-12-12', 100, 150, { isDraft: true }), trade('2026-12-13', 100, 150, { syncState: 'failed' })])
  assert.equal(buildEquitySeries(j, { range: RANGE_ALL, mode: 'native', today: TODAY }).total, 10)
})

test('the range cuts history and restarts the curve at 0', () => {
  const j = journal('a', [trade('2026-10-01', 100, 150), trade('2026-12-10', 100, 110)])
  const series = buildEquitySeries(j, { range: resolveHomeRange('1m', TODAY), mode: 'native', today: TODAY })
  assert.equal(series.total, 10)
  assert.equal(series.points[0].label, '2026-11-20')
})

test('R mode uses stops and reports closed trades it had to skip', () => {
  const j = journal('a', [trade('2026-12-10', 100, 110, { stopLoss: 95 }), trade('2026-12-11', 100, 90, { stopLoss: '' })])
  const series = buildEquitySeries(j, { range: RANGE_ALL, mode: 'r', today: TODAY })
  assert.equal(series.total, 2) // +10 / risk 5
  assert.equal(series.skipped, 1)
})

test('percent mode needs a starting balance and is a return on it', () => {
  const j = journal('a', [trade('2026-12-10', 100, 110)], { startingBalance: 1000 })
  assert.equal(buildEquitySeries(j, { range: RANGE_ALL, mode: 'pct', today: TODAY }).total, 1)
  const missing = buildScopeSeries([j, journal('b', [trade('2026-12-10', 100, 110)])], { range: RANGE_ALL, mode: 'pct', today: TODAY })
  assert.deepEqual(missing.series.map((s) => s.id), ['a'])
  assert.deepEqual(missing.unavailable.map((s) => s.id), ['b'])
})

test('a scope produces one series per journal and never a summed one', () => {
  const a = journal('a', [trade('2026-12-10', 100, 110)])
  const b = journal('b', [trade('2026-12-10', 100, 130)], { currency: 'INR' })
  const { series } = buildScopeSeries([a, b], { range: RANGE_ALL, mode: 'r', today: TODAY })
  assert.equal(series.length, 2)
  assert.deepEqual(series.map((s) => s.currency), ['USD', 'INR'])
})

test('an empty journal gives an empty series without throwing', () => {
  const series = buildEquitySeries(journal('a', []), { range: RANGE_ALL, mode: 'native', today: TODAY })
  assert.deepEqual(series.points, [])
  assert.equal(series.total, 0)
})

/* ------------------------------ guardrails -------------------------- */

test('guardrail day counts follow the sidebar rules, and no guardrails means not configured', () => {
  const rules = { stopLossRequired: true, maxTradesPerDay: 2 }
  const j = journal('a', [
    trade('2026-12-10', 100, 110), // valid stop
    trade('2026-12-11', 100, 110, { stopLoss: '' }), // missing stop: red
    trade('2026-12-12', 100, 110), trade('2026-12-12', 100, 110), trade('2026-12-12', 100, 110) // 3 trades: red
  ], { guardrails: rules })
  const counts = guardrailDayCounts(j, { from: '2026-12-01', to: TODAY })
  assert.deepEqual([counts.green, counts.red, counts.configured], [1, 2, true])
  assert.equal(ruleAdherence(counts), 1 / 3)
  assert.equal(guardrailDayCounts(journal('b', [trade('2026-12-10', 1, 2)]), {}).configured, false)
  assert.equal(ruleAdherence({ green: 0, red: 0, configured: true }), null)
})

/* ------------------------------- insights --------------------------- */

test('insights flag rule breaks with a prefilled clean-days goal', () => {
  const j = journal('a', [trade('2026-12-10', 100, 110), trade('2026-12-11', 100, 110, { stopLoss: '' })], { guardrails: { stopLossRequired: true } })
  const [first] = buildInsights(j, { today: TODAY })
  assert.equal(first.kind, 'rule-breaks')
  assert.deepEqual(first.goal, { type: 'clean_days', target: 3, period: 'month', journalId: 'a' })
  assert.match(insightText(first, () => ''), /1 of your last 2 trading days/)
})

test('insights respect the minimum sample per group', () => {
  // 4 losing Monday trades is below MIN_GROUP_SAMPLE (5): never reported
  const mondays = ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']
  const tuesdays = ['2026-11-24', '2026-12-01', '2026-12-08', '2026-12-15']
  const trades = [
    ...mondays.map((d) => trade(d, 100, 90)),
    ...tuesdays.map((d) => trade(d, 100, 110)),
    ...['2026-11-25', '2026-12-02', '2026-12-09', '2026-12-16'].map((d) => trade(d, 100, 105)),
    ...['2026-11-26', '2026-12-03', '2026-12-10', '2026-12-17'].map((d) => trade(d, 100, 105))
  ]
  assert.deepEqual(buildInsights(journal('a', trades), { today: TODAY }).filter((i) => i.kind === 'weekday'), [])
})

test('the costliest weekday is reported once it has enough trades', () => {
  const lossDays = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'] // Mondays
  const winDays = ['2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24'] // Tuesdays
  const trades = [...lossDays.map((d) => trade(d, 100, 90)), ...winDays.map((d) => trade(d, 100, 110))]
  const insight = buildInsights(journal('a', trades), { today: TODAY }).find((i) => i.kind === 'weekday')
  assert.equal(insight.subject, 'Mon')
  assert.equal(insight.unit, 'r') // every trade has a stop, so R is used
  assert.equal(insight.value, -10) // 5 trades x -2R
  assert.equal(insightText(insight, (v, u) => `${v}${u}`), 'Mondays are costing you 10r over 5 trades.')
})

test('no insights without enough closed trades or without a journal', () => {
  assert.deepEqual(buildInsights(null, { today: TODAY }), [])
  assert.deepEqual(buildInsights(journal('a', [trade('2026-12-10', 100, 90)]), { today: TODAY }), [])
})

/* --------------------------- personal bests ------------------------- */

test('best month is the highest positive month in the chosen unit', () => {
  const j = journal('a', [trade('2026-10-05', 100, 130), trade('2026-11-05', 100, 160), trade('2026-12-05', 100, 90)], { startingBalance: 1000 })
  assert.deepEqual(bestMonth(j, 'native'), { key: '2026-11', value: 60, month: 10 })
  assert.equal(bestMonth(j, 'pct').value, 6)
  assert.equal(bestMonth(journal('b', [trade('2026-12-05', 100, 90)])), null)
})

test('best setup needs five closed trades per group and prefers a strategy property', () => {
  const tagged = (date, exit, strategy) => trade(date, 100, exit, { customFields: [{ key: 's', label: 'Strategy', type: 'text', value: strategy }] })
  const trades = [
    ...Array.from({ length: 5 }, (_, i) => tagged(`2026-12-0${i + 1}`, i < 4 ? 110 : 90, 'Pullback')),
    ...Array.from({ length: 5 }, (_, i) => tagged(`2026-11-0${i + 1}`, i < 2 ? 110 : 90, 'Breakout'))
  ]
  assert.deepEqual(bestSetup(journal('a', trades)), { kind: 'strategy', label: 'Pullback', winRate: 0.8, count: 5 })
  assert.equal(bestSetup(journal('a', [trade('2026-12-01', 100, 110)])), null)
})

/* ------------------------------ attention --------------------------- */

test('attention counts failed saves, open trades without a valid stop and read-only journals', () => {
  const live = journal('a', [
    trade('2026-12-10', 100, ''), // open, valid stop
    trade('2026-12-11', 100, '', { stopLoss: '' }), // open, no stop
    trade('2026-12-12', 100, 110, { syncState: 'failed' }),
    trade('2026-12-13', 100, '', { isDraft: true })
  ], { readOnly: true })
  const backtest = journal('bt', [trade('2026-12-10', 100, '', { stopLoss: '' })], { mode: 'backtest' })
  assert.deepEqual(computeAttention([live, backtest]), { failedSaves: 1, openTrades: 2, openWithoutStop: 1, readOnlyJournals: 1 })
})

/* ------------------------------- greeting --------------------------- */

test('greeting follows the hour and the name falls back to the username', () => {
  assert.equal(greetingFor(8), 'Good morning')
  assert.equal(greetingFor(13), 'Good afternoon')
  assert.equal(greetingFor(19), 'Good evening')
  assert.equal(greetingFor(2), 'Good evening')
  assert.equal(firstNameOf({ fullname: ' Sam Mehta ', username: 'sm' }), 'Sam')
  assert.equal(firstNameOf({ fullname: '', username: 'sm_trades' }), 'sm_trades')
  assert.equal(firstNameOf(null), '')
})
