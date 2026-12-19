import assert from 'node:assert/strict'
import test from 'node:test'
import { GOAL_TYPES, GOAL_TYPE_KEYS, METRIC_TYPE_KEYS, computeGoalProgress, daysLeftInPeriod, describeGoal, describeRepeat, finishedCount, formatDueDate, periodName, periodRange, repeatRange, starsEarned, streakOf, summariseGoals } from './goals.js'

const TODAY = '2026-12-19' // Saturday

let counter = 0
const trade = (date, entry, exit, extra = {}) => ({
  id: `t${(counter += 1)}`, date, entry, exit, entryPrice: entry, exitPrice: exit, quantity: 1, direction: 'Long', stopLoss: entry - 5, createdAt: `${date}T10:00:00Z`, ...extra
})
const journal = (id, trades, extra = {}) => ({ id, name: id, mode: 'live', currency: 'USD', trades, ...extra })
const progress = (goal, journals, plansByJournal = {}) => computeGoalProgress({ period: 'month', ...goal }, { journals, plansByJournal, today: TODAY })

test('period ranges: Monday to Sunday weeks and calendar months', () => {
  assert.deepEqual(periodRange('week', TODAY), { from: '2026-12-14', to: '2026-12-20' })
  assert.deepEqual(periodRange('week', '2026-12-14'), { from: '2026-12-14', to: '2026-12-20' })
  assert.deepEqual(periodRange('week', '2026-12-20'), { from: '2026-12-14', to: '2026-12-20' })
  assert.deepEqual(periodRange('month', TODAY), { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(periodRange('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' })
  assert.equal(daysLeftInPeriod('month', TODAY), 12)
  assert.equal(daysLeftInPeriod('week', TODAY), 1)
  assert.equal(periodName('month', TODAY), 'December')
  assert.equal(periodName('week', TODAY), 'This week')
})

test('trades logged counts live journals only unless a journal is chosen', () => {
  const live = journal('live', [trade('2026-12-02', 1, 2), trade('2026-11-30', 1, 2), trade('2026-12-03', 1, 2, { isDraft: true })])
  const bt = journal('bt', [trade('2026-12-02', 1, 2), trade('2026-12-03', 1, 2)], { mode: 'backtest' })
  const all = progress({ type: 'trades_logged', target: 4 }, [live, bt])
  assert.deepEqual([all.current, all.ratio, all.state], [1, 0.25, 'progress'])
  const chosen = progress({ type: 'trades_logged', target: 2, journalId: 'bt' }, [live, bt])
  assert.deepEqual([chosen.current, chosen.state, chosen.done], [2, 'done', true])
})

test('journal days merge trades and daily plans; plans written counts every plan in the period', () => {
  const j = journal('a', [trade('2026-12-02', 1, 2), trade('2026-12-02', 1, 2), trade('2026-12-03', 1, 2)])
  const plans = { a: [{ date: '2026-12-03', scope: 'day' }, { date: '2026-12-04', scope: 'day' }, { date: '2026-12-07', scope: 'week' }, { date: '2026-11-30', scope: 'day' }] }
  assert.equal(progress({ type: 'journal_days', target: 5 }, [j], plans).current, 3)
  assert.equal(progress({ type: 'plans_written', target: 5 }, [j], plans).current, 3)
})

test('clean days follow the guardrail rules and need guardrails', () => {
  const rules = { stopLossRequired: true }
  const j = journal('a', [trade('2026-12-02', 100, 110), trade('2026-12-03', 100, 110, { stopLoss: '' }), trade('2026-12-04', 100, 90)], { guardrails: rules })
  const result = progress({ type: 'clean_days', target: 5, journalId: 'a' }, [j])
  assert.deepEqual([result.current, result.ratio], [2, 0.4])
  const none = progress({ type: 'clean_days', target: 5, journalId: 'a' }, [journal('a', [])])
  assert.equal(none.unavailable, 'no-guardrails')
  assert.equal(none.state, 'unavailable')
})

test('max trades per day is clean until a day goes over', () => {
  const j = journal('a', [trade('2026-12-02', 1, 2), trade('2026-12-02', 1, 2), trade('2026-12-03', 1, 2)])
  assert.equal(progress({ type: 'max_trades_per_day', target: 2, journalId: 'a' }, [j]).state, 'clean')
  const broken = progress({ type: 'max_trades_per_day', target: 1, journalId: 'a' }, [j])
  assert.deepEqual([broken.state, broken.daysOver, broken.done], ['broken', 1, false])
})

test('win rate and expectancy wait for 10 closed trades', () => {
  const few = journal('a', Array.from({ length: 9 }, (_, i) => trade(`2026-12-0${i + 1}`, 100, 110)))
  const waiting = progress({ type: 'win_rate', target: 50, journalId: 'a' }, [few])
  assert.deepEqual([waiting.state, waiting.sample, waiting.needed], ['waiting', 9, 10])

  const ten = journal('a', Array.from({ length: 10 }, (_, i) => trade(`2026-12-${String(i + 1).padStart(2, '0')}`, 100, i < 6 ? 110 : 95)))
  const rate = progress({ type: 'win_rate', target: 50, journalId: 'a' }, [ten])
  assert.deepEqual([rate.current, rate.state], [60, 'done'])
  // 6 wins of +2R and 4 losses of -1R: expectancy is +0.8R
  assert.equal(progress({ type: 'expectancy_r', target: 0.5, journalId: 'a' }, [ten]).state, 'done')
  assert.equal(progress({ type: 'expectancy_r', target: 1, journalId: 'a' }, [ten]).state, 'progress')
})

test('net R and net P&L add up the period; a negative target is a loss cap', () => {
  const j = journal('a', [trade('2026-12-02', 100, 110), trade('2026-12-03', 100, 95)]) // +2R, -1R ; +10, -5
  assert.deepEqual([progress({ type: 'net_r', target: 4, journalId: 'a' }, [j]).current, progress({ type: 'net_r', target: 4, journalId: 'a' }, [j]).ratio], [1, 0.25])
  assert.equal(progress({ type: 'net_pnl', target: 5, journalId: 'a' }, [j]).state, 'done')
  assert.equal(progress({ type: 'net_pnl', target: -3, journalId: 'a' }, [j]).state, 'clean')
  assert.equal(progress({ type: 'net_pnl', target: -3, journalId: 'a' }, [journal('a', [trade('2026-12-02', 100, 90)])]).state, 'broken')
})

test('trades outside the period never count, and the week is Monday to Sunday', () => {
  const j = journal('a', [trade('2026-12-13', 1, 2), trade('2026-12-14', 1, 2), trade('2026-12-18', 1, 2)]) // Sun, Mon, Fri
  assert.equal(progress({ type: 'trades_logged', target: 5, period: 'week' }, [j]).current, 2)
})

test('a goal whose journal was removed is unavailable, never a crash', () => {
  const result = progress({ type: 'net_r', target: 2, journalId: 'gone' }, [journal('a', [])])
  assert.equal(result.unavailable, 'journal-missing')
  assert.equal(progress({ type: 'nonsense', target: 2, title: 'My goal' }, []).state, 'progress')
})

test('goal wording and the summary line', () => {
  const money = (value, { signed } = {}) => `${signed && value > 0 ? '+' : ''}$${Math.abs(value)}`
  assert.equal(describeGoal({ type: 'trades_logged', target: 1 }), 'Log 1 trade')
  assert.equal(describeGoal({ type: 'journal_days', target: 20 }), 'Journal on 20 days')
  assert.equal(describeGoal({ type: 'max_trades_per_day', target: 3 }), 'No more than 3 trades a day')
  assert.equal(describeGoal({ type: 'net_pnl', target: 500 }, money), 'Net +$500')
  assert.equal(describeGoal({ type: 'net_r', target: -3 }), 'Stay above -3R')
  assert.equal(describeGoal({ type: 'win_rate', target: 55, title: 'Be patient' }), 'Be patient')

  const summary = summariseGoals([{ state: 'done', ratio: 1 }, { state: 'clean', ratio: 1 }, { state: 'progress', ratio: 0.5 }, { state: 'unavailable', unavailable: 'x', ratio: 0 }])
  assert.deepEqual([summary.done, summary.total], [2, 4])
  assert.equal(summary.overall, 2.5 / 4)
})

test('the client and server agree on which goal types exist', async () => {
  const { readFileSync } = await import('node:fs')
  const server = readFileSync(new URL('../../../backend/src/utils/goalsConfig.js', import.meta.url), 'utf8')
  const block = server.slice(server.indexOf('export const GOAL_TYPES'), server.indexOf('export const GOAL_TYPE_KEYS'))
  const serverKeys = [...block.matchAll(/^\s{2}([a-z_]+):\s*\{/gm)].map((match) => match[1])
  assert.deepEqual([...serverKeys].sort(), [...GOAL_TYPE_KEYS].sort())
  for (const key of serverKeys) {
    const row = block.split('\n').find((line) => line.trim().startsWith(`${key}:`))
    const min = Number(/min: (-?[\d_.]+)/.exec(row)?.[1]?.replaceAll('_', ''))
    if (Number.isFinite(min)) assert.equal(GOAL_TYPES[key].min, min, key)
  }
})

const own = (fields) => ({ type: 'custom', title: 'Review my week', target: 1, repeat: 'none', dueDate: null, completions: [], ...fields })

test('an own one-off goal is done once ticked, and overdue only while it is still open', () => {
  assert.equal(GOAL_TYPES.custom.kind, 'check')
  assert.ok(!METRIC_TYPE_KEYS.includes('custom'))
  const open = progress(own({ dueDate: '2026-12-18' }), [])
  assert.deepEqual([open.state, open.done, open.overdue, open.daysUntilDue], ['progress', false, true, -1])
  const done = progress(own({ dueDate: '2026-12-18', completions: ['2026-12-19'] }), [])
  assert.deepEqual([done.state, done.done, done.overdue, done.ratio], ['done', true, false, 1])
  assert.equal(describeGoal(own({ title: 'Review my week' })), 'Review my week')
})

test('a repeating goal counts only the ticks of the current day, week or month', () => {
  const weekly = own({ repeat: 'weekly', target: 3, completions: ['2026-12-10', '2026-12-14', '2026-12-16'] })
  const result = progress(weekly, [])
  assert.deepEqual([result.current, result.done, result.ratio], [2, false, 2 / 3])
  assert.equal(progress(own({ repeat: 'daily', completions: ['2026-12-18'] }), []).done, false)
  assert.equal(progress(own({ repeat: 'daily', completions: ['2026-12-19'] }), []).done, true)
  assert.equal(progress(own({ repeat: 'monthly', completions: ['2026-12-01'] }), []).done, true)
  assert.deepEqual(repeatRange('weekly', TODAY), { from: '2026-12-14', to: '2026-12-20' })
  assert.equal(repeatRange('none', TODAY), null)
})

test('a repeating goal that has passed its end date is ended', () => {
  assert.equal(progress(own({ repeat: 'daily', dueDate: '2026-12-18' }), []).ended, true)
  assert.equal(progress(own({ repeat: 'daily', dueDate: '2026-12-19' }), []).ended, false)
  assert.equal(progress(own({ repeat: 'none', dueDate: '2026-12-18' }), []).ended, false)
})

test('streaks count finished periods in a row; the period in progress does not break one', () => {
  const daily = own({ repeat: 'daily', completions: ['2026-12-15', '2026-12-17', '2026-12-18'] })
  assert.equal(streakOf(daily, TODAY), 2) // 17th and 18th; today still open
  assert.equal(streakOf({ ...daily, completions: [...daily.completions, '2026-12-19'] }, TODAY), 3)
  assert.equal(streakOf(own({ repeat: 'daily', completions: ['2026-12-10'] }), TODAY), 0)
  const weekly = own({ repeat: 'weekly', target: 2, completions: ['2026-12-01', '2026-12-02', '2026-12-08', '2026-12-09'] })
  assert.equal(streakOf(weekly, TODAY), 2) // weeks of 1 Dec and 8 Dec; the week of 14 Dec is still open
  assert.equal(streakOf(own(), TODAY), 0)
})

test('every finished goal or period is one star', () => {
  assert.equal(finishedCount(own({ completions: ['2026-12-19'] })), 1)
  assert.equal(finishedCount(own()), 0)
  const weekly = own({ repeat: 'weekly', target: 2, completions: ['2026-12-01', '2026-12-02', '2026-12-08', '2026-12-14', '2026-12-15'] })
  assert.equal(finishedCount(weekly), 2) // the week of 8 Dec only has one tick
  assert.equal(starsEarned([weekly, own({ completions: ['2026-12-19'] }), { type: 'net_r', target: 3, completions: ['2026-12-19'] }]), 3)
})

test('own-goal wording', () => {
  assert.equal(formatDueDate('2026-12-19', TODAY), 'Today')
  assert.equal(formatDueDate('2026-12-20', TODAY), 'Tomorrow')
  assert.equal(formatDueDate('2026-12-18', TODAY), 'Yesterday')
  assert.equal(formatDueDate('2026-12-23', TODAY), 'Wed')
  assert.equal(formatDueDate('2026-12-31', TODAY), '31 Dec')
  assert.equal(formatDueDate('2027-01-05', TODAY), '5 Jan 2027')
  assert.equal(formatDueDate(null, TODAY), '')
  assert.equal(describeRepeat(own()), '')
  assert.equal(describeRepeat(own({ target: 3 })), '3 times')
  assert.equal(describeRepeat(own({ repeat: 'daily' })), 'Every day')
  assert.equal(describeRepeat(own({ repeat: 'weekly', target: 3 })), '3 times a week')
  assert.equal(describeRepeat(own({ repeat: 'monthly' })), 'Every month')
})
