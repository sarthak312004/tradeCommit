import { useEffect, useRef, useState } from 'react'
import { GOAL_PERIODS, GOAL_REPEATS, GOAL_TYPES, METRIC_TYPE_KEYS, REPEAT_LABEL } from '../../utils/goals'
import { friendlyName } from './homeFormat'
import DatePicker from './DatePicker'
import Select from './Select'
import { inputClass, mutedText, primaryBtn, segment, segmentWrap, subtleBtn } from './ui'

const TYPE_HELP = {
  trades_logged: 'Trades you record in the period.',
  journal_days: 'Days with a trade or a daily plan.',
  plans_written: 'Daily and weekly plans you write.',
  clean_days: 'Trading days where every guardrail held.',
  max_trades_per_day: 'Stay at or under this many trades on any day.',
  win_rate: 'Unlocks after 10 closed trades in the period.',
  expectancy_r: 'Unlocks after 10 closed trades with a stop loss.',
  net_r: 'Total R for the period. A negative number is a loss limit.',
  net_pnl: 'Total profit or loss in the journal’s currency. A negative number is a loss limit.'
}
const TARGET_UNIT = { trades_logged: 'trades', journal_days: 'days', plans_written: 'plans', clean_days: 'days', max_trades_per_day: 'trades a day', win_rate: '%', expectancy_r: 'R', net_r: 'R', net_pnl: '' }
const REPEAT_OPTIONS = GOAL_REPEATS.map((value) => ({ value, label: REPEAT_LABEL[value] }))
const TYPE_OPTIONS = METRIC_TYPE_KEYS.map((key) => ({ value: key, label: GOAL_TYPES[key].label }))

function Stepper({ value, onChange, min = 1, max = 100, label }) {
  const button = 'flex h-full w-7 cursor-pointer items-center justify-center text-sm text-zinc-500 transition hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:text-zinc-100'
  return (
    <div role="group" aria-label={label} className="inline-flex h-8 items-center rounded-lg border border-zinc-300 dark:border-white/[0.12]">
      <button type="button" aria-label="Fewer times" disabled={value <= min} onClick={() => onChange(value - 1)} className={`${button} rounded-l-lg`}>−</button>
      <span aria-live="polite" className="min-w-[4rem] px-1 text-center text-xs font-medium tabular-nums text-zinc-700 dark:text-zinc-200">{value} {value === 1 ? 'time' : 'times'}</span>
      <button type="button" aria-label="More times" disabled={value >= max} onClick={() => onChange(value + 1)} className={`${button} rounded-r-lg`}>+</button>
    </div>
  )
}

/**
 * The goal composer. By default it is the small form every goal app has: a name, an optional due date, how often it
 * repeats and how many times. "Track a trading metric instead" swaps in the automatic goals (trades logged, win rate…)
 * that measure themselves from the journal. `initial` can prefill a goal (for example from "Make it a goal");
 * editing a tracked goal only changes target, period and name: the type and journal are what that goal IS.
 */
function GoalForm({ journals, initial, editing, today, onSubmit, onClose }) {
  const startsTracked = Boolean(initial?.type && initial.type !== 'custom')
  const [tracked, setTracked] = useState(startsTracked)
  const [title, setTitle] = useState(initial?.title ?? '')
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '')
  const [repeat, setRepeat] = useState(initial?.repeat ?? 'none')
  const [times, setTimes] = useState(initial?.type === 'custom' ? initial.target : 1)
  const [type, setType] = useState(startsTracked ? initial.type : 'trades_logged')
  const [target, setTarget] = useState(startsTracked && initial.target !== undefined ? String(initial.target) : '')
  const [period, setPeriod] = useState(initial?.period ?? 'month')
  const [journalId, setJournalId] = useState(initial?.journalId ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const titleRef = useRef(null)

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: false })
  }, [tracked])

  const rule = GOAL_TYPES[type]
  const needsJournal = rule.journal === 'required'
  const chosenJournal = journals.find((journal) => journal.id === journalId)
  const unit = type === 'net_pnl' ? chosenJournal?.currency ?? '' : TARGET_UNIT[type]
  const journalOptions = [
    ...(needsJournal ? [] : [{ value: '', label: 'All live journals' }]),
    ...journals.map((journal) => ({ value: journal.id, label: friendlyName(journal.name), meta: journal.mode === 'backtest' ? 'Backtest' : undefined }))
  ]

  const changeType = (next) => {
    setType(next)
    setError('')
    if (GOAL_TYPES[next].journal === 'required' && !journalId) setJournalId(journals.find((journal) => journal.mode !== 'backtest')?.id ?? journals[0]?.id ?? '')
  }
  const startTracking = () => {
    setTracked(true)
    setError('')
    if (needsJournal && !journalId) setJournalId(journals.find((journal) => journal.mode !== 'backtest')?.id ?? journals[0]?.id ?? '')
  }
  const escape = (event) => event.key === 'Escape' && !busy && onClose()

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    let payload
    if (tracked) {
      const value = Number(target)
      if (target.trim() === '' || !Number.isFinite(value)) return setError('Enter a target')
      if (rule.kind !== 'value' && !Number.isInteger(value)) return setError('Use a whole number')
      if (value < rule.min || value > rule.max) return setError(`Target must be between ${rule.min} and ${rule.max}`)
      if (needsJournal && !journalId) return setError('Choose a journal')
      const changes = { target: value, period, title: title.trim() }
      payload = editing ? changes : { type, ...changes, ...(journalId ? { journalId } : {}) }
    } else {
      const name = title.trim()
      if (!name) return setError('Give your goal a name')
      payload = editing ? { title: name, target: times, repeat, dueDate } : { type: 'custom', title: name, target: times, repeat, ...(dueDate ? { dueDate } : {}) }
    }
    setBusy(true)
    setError('')
    try {
      await onSubmit(payload)
      onClose()
    } catch (submitError) {
      setError(submitError?.message || 'Could not save the goal')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} aria-label={editing ? 'Edit goal' : 'New goal'} className="rounded-xl border border-zinc-300 bg-white p-3 shadow-sm dark:border-white/[0.14] dark:bg-night">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0 rounded-full border border-zinc-400 dark:border-zinc-500" />
        <input
          ref={titleRef}
          aria-label={tracked ? 'Name (optional)' : 'Goal name'}
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={escape}
          placeholder={tracked ? 'Name (optional)' : 'What do you want to get done?'}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-500 dark:text-zinc-100"
        />
      </div>

      {!tracked ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-[34px]">
          <DatePicker value={dueDate} onChange={setDueDate} today={today} label={repeat === 'none' ? 'Due date' : 'End date'} emptyLabel={repeat === 'none' ? 'Due date' : 'End date'} />
          <Select variant="chip" ariaLabel="Repeat" value={repeat} onChange={setRepeat} options={REPEAT_OPTIONS} />
          <Stepper label={repeat === 'none' ? 'Times to complete' : `Times ${repeat === 'daily' ? 'a day' : repeat === 'weekly' ? 'a week' : 'a month'}`} value={times} onChange={setTimes} />
        </div>
      ) : (
        <div className="mt-3 space-y-3 border-t border-zinc-200 pt-3 dark:border-white/[0.09]">
          {!editing && (
            <div>
              <label htmlFor="goal-type" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Measure</label>
              <Select id="goal-type" variant="field" ariaLabel="Measure" value={type} onChange={changeType} options={TYPE_OPTIONS} />
              <p className={`mt-1 text-xs ${mutedText}`}>{TYPE_HELP[type]}</p>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="goal-target" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Target {unit && <span className="font-normal text-zinc-500">({unit})</span>}</label>
              <input id="goal-target" type="number" inputMode="decimal" step={rule.kind === 'value' ? 'any' : '1'} value={target} onChange={(event) => setTarget(event.target.value)} onKeyDown={escape} className={inputClass} autoComplete="off" />
            </div>
            <div>
              <span className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Resets</span>
              <div role="group" aria-label="Period" className={segmentWrap}>
                {GOAL_PERIODS.map((value) => (
                  <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)} className={segment(period === value)}>{value === 'week' ? 'Weekly' : 'Monthly'}</button>
                ))}
              </div>
            </div>
          </div>
          {!editing && (
            <div>
              <label htmlFor="goal-journal" className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Journal</label>
              <Select id="goal-journal" variant="field" ariaLabel="Journal" value={journalId} onChange={setJournalId} options={journalOptions} />
            </div>
          )}
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-xs text-rose-500 sm:pl-[34px]">{error}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 sm:pl-[34px]">
        {!editing && !tracked ? (
          <button type="button" onClick={startTracking} className="text-xs font-medium text-zinc-600 underline-offset-2 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100">Track a trading metric instead</button>
        ) : !editing && tracked && !startsTracked ? (
          <button type="button" onClick={() => { setTracked(false); setError('') }} className="text-xs font-medium text-zinc-600 underline-offset-2 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100">Back to a simple goal</button>
        ) : <span />}
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={subtleBtn}>Cancel</button>
          <button type="submit" disabled={busy} className={`${primaryBtn} !h-8 !px-4 !text-xs`}>{busy ? 'Saving…' : editing ? 'Save' : 'Add goal'}</button>
        </div>
      </div>
    </form>
  )
}

export default GoalForm
