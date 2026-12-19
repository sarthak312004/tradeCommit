import { useEffect, useMemo, useRef, useState } from 'react'
import { computeGoalProgress, daysLeftInPeriod, describeGoal, describeRepeat, formatDueDate, periodName, periodRange, starsEarned, streakOf, summariseGoals } from '../../utils/goals'
import { formatMoney, formatR } from '../../utils/tradeAnalytics'
import { CheckIcon, PlusIcon } from '../../utils/Icons.jsx'
import { openUpgrade } from '../../utils/upgrade'
import { MASK, typeScale } from './homeFormat'
import GoalForm from './GoalForm'
import { Confetti, RewardToast, Star } from './Reward'
import { useReward } from './useReward'
import { card, mutedText, popover, reducedMotion } from './ui'
import { useDismiss } from './useDismiss'

const UNAVAILABLE_TEXT = {
  'no-guardrails': 'Set up Guardrails to track this',
  'journal-missing': 'The journal for this goal was deleted',
  unknown: 'Use this goal as a custom goal'
}
const PRAISE = ['Nice work.', 'Done and dusted.', 'One more in the books.', 'That’s how it compounds.', 'Small wins add up.']
const UNIT = { daily: 'day', weekly: 'week', monthly: 'month' }
const THIS_PERIOD = { daily: 'today', weekly: 'this week', monthly: 'this month' }

const icon = 'h-3.5 w-3.5 shrink-0'
function CalendarIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={icon}>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2.5" /><path d="M3 8.5h14M7 3v3M13 3v3" />
    </svg>
  )
}
function RepeatIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={icon}>
      <path d="M4 9V8a3 3 0 0 1 3-3h8m0 0-2.2-2.2M15 5l-2.2 2.2M16 11v1a3 3 0 0 1-3 3H5m0 0 2.2 2.2M5 15l2.2-2.2" />
    </svg>
  )
}
function FlameIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={icon}>
      <path d="M10.6 1.8c.4 2.4-.7 3.6-1.9 5-1.2 1.4-2.4 2.9-2.4 5.1A4.7 4.7 0 0 0 11 16.6a4.5 4.5 0 0 0 4.1-4.6c0-1.7-.8-3.1-1.6-4.2-.2 1-.7 1.8-1.4 2.2.4-2.7-.1-5.6-1.5-8.2Z" />
    </svg>
  )
}

function Ring({ ratio }) {
  const size = 52
  const stroke = 5
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return (
    <div className="relative h-[52px] w-[52px] shrink-0" role="img" aria-label={`${Math.round(ratio * 100)}% of goals reached`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-zinc-200 dark:stroke-white/10" />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - ratio)} className="stroke-sky-500 transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">{Math.round(ratio * 100)}%</span>
    </div>
  )
}

/** The round check of one of your own goals. Click to tick it (it fills as you go when it needs several ticks), click again to undo. */
function Tick({ goal, progress, title, busy, onTick }) {
  const ref = useRef(null)
  const done = progress.done
  const wasDone = useRef(done)
  const partial = goal.target > 1 && progress.current > 0 && !done
  const size = 22
  const radius = 9
  const circumference = 2 * Math.PI * radius

  useEffect(() => {
    if (done && !wasDone.current && !reducedMotion()) {
      ref.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 340, easing: 'ease-out' })
    }
    wasDone.current = done
  }, [done])

  const label = progress.ended ? `${title} has ended` : done ? `Mark ${title} as not done` : goal.target > 1 ? `Tick ${title} (${progress.current} of ${goal.target})` : `Mark ${title} as done`
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={done}
      disabled={busy || progress.ended}
      onClick={onTick}
      className="group -ml-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={`relative flex h-[22px] w-[22px] items-center justify-center rounded-full border transition-colors ${done ? 'border-sky-500 bg-sky-500 text-white' : 'border-zinc-400 group-hover:border-sky-500 dark:border-zinc-500'}`}>
        {partial && (
          <svg width={size} height={size} className="absolute -inset-px -rotate-90" aria-hidden="true">
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress.ratio)} className="stroke-sky-500" />
          </svg>
        )}
        <CheckIcon className={`h-3 w-3 transition-opacity ${done ? 'opacity-100' : 'text-sky-500 opacity-0 group-hover:opacity-60'}`} />
      </span>
    </button>
  )
}

function RowMenu({ title, items }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const ref = useRef(null)
  const close = () => {
    setOpen(false)
    setConfirming(false)
  }
  useDismiss(ref, open, close)

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" aria-label={`Options for ${title}`} aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} className="-mr-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors duration-150 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:hover:bg-white/10">
        <span aria-hidden="true" className="text-base leading-none">⋯</span>
      </button>
      {open && (
        <div role="menu" className={`absolute right-0 top-full z-20 mt-1 w-44 ${popover}`}>
          {items.map((item) => {
            const danger = item.danger
            const asking = danger && confirming
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  if (danger && !confirming) return setConfirming(true)
                  close()
                  item.onSelect()
                }}
                className={`flex h-8 w-full cursor-pointer items-center rounded-lg px-2.5 text-left text-sm focus:outline-none focus-visible:bg-zinc-100 dark:focus-visible:bg-white/[0.07] ${asking ? 'bg-rose-500/10 font-medium text-rose-600 dark:text-rose-400' : danger ? 'text-zinc-700 hover:bg-zinc-100 hover:text-rose-600 dark:text-zinc-300 dark:hover:bg-white/[0.07] dark:hover:text-rose-400' : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/[0.07]'}`}
              >
                {asking ? 'Confirm delete' : item.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Meta({ children, tone = '' }) {
  return <span className={`inline-flex items-center gap-1 text-xs ${tone || mutedText}`}>{children}</span>
}

function GoalRow({ goal, progress, title, valueText, today, busy, onTick, onEdit, onUndo, onArchive, onDelete }) {
  const own = goal.type === 'custom'
  const reached = progress.state === 'done' || progress.state === 'clean'
  const barColor = progress.state === 'broken' ? 'bg-rose-500' : reached ? 'bg-emerald-500' : 'bg-sky-500'
  const repeatText = own ? describeRepeat(goal) : ''
  const unit = UNIT[goal.repeat]
  const menu = [
    { label: 'Edit', onSelect: () => onEdit(goal) },
    ...(own && progress.current > 0 && !progress.done ? [{ label: 'Undo last tick', onSelect: () => onUndo(goal) }] : []),
    { label: 'Archive', onSelect: () => onArchive(goal) },
    { label: 'Delete', danger: true, onSelect: () => onDelete(goal) }
  ]

  return (
    <li className={`py-3 ${progress.ended ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3">
        {own ? (
          <Tick goal={goal} progress={progress} title={title} busy={busy} onTick={onTick} />
        ) : (
          <span aria-hidden="true" className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${reached ? 'border-sky-500 bg-sky-500 text-white' : progress.state === 'broken' ? 'border-rose-500' : 'border-zinc-400 dark:border-zinc-500'}`}>
            {reached && <CheckIcon className="h-3 w-3" />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className={`truncate text-sm ${reached ? 'text-zinc-500 line-through dark:text-zinc-400' : 'text-zinc-900 dark:text-zinc-100'}`}>{title}</p>
            {!own && <p className={`shrink-0 text-sm font-medium tabular-nums ${progress.state === 'broken' ? 'text-rose-500' : reached ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-700 dark:text-zinc-200'}`}>{valueText}</p>}
          </div>

          {own ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              {goal.dueDate && (
                <Meta tone={progress.overdue ? 'text-rose-500' : ''}>
                  <CalendarIcon />
                  {progress.ended ? 'Ended' : `${goal.repeat !== 'none' ? 'Until ' : ''}${formatDueDate(goal.dueDate, today)}`}
                </Meta>
              )}
              {repeatText && <Meta><RepeatIcon />{repeatText}</Meta>}
              {goal.target > 1 && !progress.ended && <Meta>{progress.current}/{goal.target}{THIS_PERIOD[goal.repeat] ? ` ${THIS_PERIOD[goal.repeat]}` : ''}</Meta>}
              {progress.streak >= 2 && <Meta tone="text-amber-600 dark:text-amber-400"><FlameIcon />{progress.streak} {unit} streak</Meta>}
            </div>
          ) : progress.unavailable ? (
            <p className={`mt-1 text-xs ${mutedText}`}>{UNAVAILABLE_TEXT[progress.unavailable]}</p>
          ) : (
            <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.ratio * 100)} aria-label={title} className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
              <div className={`h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none ${barColor}`} style={{ width: `${Math.max(progress.ratio * 100, progress.ratio > 0 ? 3 : 0)}%` }} />
            </div>
          )}
        </div>
        <RowMenu title={title} items={menu} />
      </div>
    </li>
  )
}

function GoalsPanel({ goalsState, journals, plansByJournal, today, hidden, entitlements, prefill, ready = true }) {
  const { goals, isLoading, error, retry, createGoal, updateGoal, removeGoal } = goalsState
  const [formState, setFormState] = useState(null) // { editing?: goal, initial? }
  const [showArchived, setShowArchived] = useState(false)
  const [actionError, setActionError] = useState('')
  const [pending, setPending] = useState(() => new Set())
  const { burst, fire, clear } = useReward()
  const sectionRef = useRef(null)

  const active = goals.filter((goal) => goal.status === 'active')
  const archived = goals.filter((goal) => goal.status === 'archived')
  const journalById = useMemo(() => new Map(journals.map((journal) => [journal.id, journal])), [journals])

  const progressOf = useMemo(
    () => new Map(active.map((goal) => [goal.id, computeGoalProgress(goal, { journals, plansByJournal, today })])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `active` is derived from `goals`
    [goals, journals, plansByJournal, today]
  )
  const summary = summariseGoals(active.filter((goal) => !progressOf.get(goal.id).ended).map((goal) => progressOf.get(goal.id)))
  const monthly = active.some((goal) => goal.type !== 'custom' && goal.period === 'month')
  const limit = entitlements?.maxActiveGoals ?? null
  const atLimit = limit !== null && active.filter((goal) => !(goal.type === 'custom' && goal.repeat === 'none' && progressOf.get(goal.id)?.done)).length >= limit
  const stars = starsEarned(goals)

  // open goals first (soonest due first), finished ones below, ended ones last
  const ordered = useMemo(() => {
    const rank = (goal) => {
      const progress = progressOf.get(goal.id)
      return progress.ended ? 2 : progress.state === 'done' || progress.state === 'clean' ? 1 : 0
    }
    return [...active].sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `active` and `progressOf` are derived from the same inputs
  }, [goals, progressOf])

  const money = (value, options) => (hidden ? MASK : formatMoney(value, { currency: journalById.get(options?.goalJournal)?.currency, ...options }))
  const valueText = (goal, progress) => {
    if (progress.unavailable) return '–'
    if (progress.state === 'waiting') return `${progress.sample}/${progress.needed} trades`
    if (progress.state === 'clean') return 'Clean'
    if (progress.state === 'broken') return progress.daysOver ? `${progress.daysOver} ${progress.daysOver === 1 ? 'day' : 'days'} over` : 'Broken'
    switch (goal.type) {
      case 'win_rate': return `${progress.current.toFixed(0)}% / ${goal.target}%`
      case 'expectancy_r': return `${formatR(progress.current)} / ${formatR(goal.target)}`
      case 'net_r': return `${formatR(progress.current)} / ${formatR(goal.target)}`
      case 'net_pnl': return hidden ? MASK : `${money(progress.current, { goalJournal: goal.journalId })} / ${money(goal.target, { goalJournal: goal.journalId })}`
      default: return `${progress.current}/${goal.target}`
    }
  }
  const titleOf = (goal) => describeGoal(goal, (value, options) => money(value, { ...options, goalJournal: goal.journalId }))

  const openNew = (initial) => {
    if (atLimit) return openUpgrade('maxActiveGoals')
    setFormState({ initial })
  }
  const run = async (action) => {
    setActionError('')
    try {
      return { ok: true, value: await action() }
    } catch (runError) {
      setActionError(runError?.message || 'Something went wrong. Try again.')
      return { ok: false }
    }
  }

  /* ------------------------------ rewards ------------------------------ */
  const praise = (updated) => {
    const streak = streakOf(updated, today)
    if (streak >= 2) return `${streak} ${UNIT[updated.repeat]}s in a row`
    return PRAISE[updated.completions.length % PRAISE.length]
  }
  const celebrate = (title, message, origin) => fire({ title, message, x: origin.x, y: origin.y })

  const tick = async (goal, event, undo = false) => {
    const progress = progressOf.get(goal.id)
    if (pending.has(goal.id) || progress.ended) return
    const rect = event?.currentTarget?.getBoundingClientRect()
    const origin = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 3 }
    const removing = undo || progress.current >= goal.target
    setPending((current) => new Set(current).add(goal.id))
    const outcome = await run(() => updateGoal(goal.id, { complete: !removing, on: today }))
    setPending((current) => {
      const next = new Set(current)
      next.delete(goal.id)
      return next
    })
    if (outcome.ok && !removing && progress.current + 1 >= goal.target) celebrate(titleOf(goal), praise(outcome.value), origin)
  }

  // Tracked goals finish by themselves when you log trades or plans, so they are rewarded when the page sees it happen
  // (never for what was already done when the page loaded).
  const seenDone = useRef(null)
  useEffect(() => {
    if (!ready || isLoading || error) return
    const now = new Map()
    for (const goal of active) {
      const progress = progressOf.get(goal.id)
      if (goal.type !== 'custom' && progress.state === 'done') now.set(`${goal.id}:${periodRange(goal.period, today).from}`, goal)
    }
    const before = seenDone.current
    seenDone.current = new Set(now.keys())
    if (before === null) return
    const finished = [...now].find(([key]) => !before.has(key))
    if (!finished) return
    const rect = sectionRef.current?.getBoundingClientRect()
    celebrate(titleOf(finished[1]), PRAISE[now.size % PRAISE.length], { x: (rect?.left ?? 0) + 48, y: (rect?.top ?? 0) + 48 })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to progress only
  }, [ready, isLoading, error, progressOf])

  // "Make it a goal" from the insight card opens the form prefilled (the parent has already checked the plan limit)
  const [dismissedPrefill, setDismissedPrefill] = useState(null)
  const prefillOpen = Boolean(prefill) && prefill !== dismissedPrefill
  const form = formState ?? (prefillOpen ? { initial: prefill } : null)
  const closeForm = () => {
    setFormState(null)
    if (prefill) setDismissedPrefill(prefill)
  }
  const composer = (editing) => (
    <GoalForm
      key={editing ? editing.id : 'new'}
      journals={journals}
      initial={form.initial}
      editing={Boolean(editing)}
      today={today}
      onSubmit={(values) => (editing ? updateGoal(editing.id, values) : createGoal(values))}
      onClose={closeForm}
    />
  )

  return (
    <section ref={sectionRef} aria-label="Goals" className={`${card} flex flex-col p-6`}>
      <div className="flex items-center gap-4">
        {active.length > 0 && <Ring ratio={summary.overall} />}
        <div className="min-w-0 flex-1">
          <h2 className={`text-zinc-900 dark:text-zinc-100 ${typeScale.title}`}>Goals</h2>
          <p className={`mt-0.5 text-sm ${mutedText}`}>
            {active.length === 0 ? 'Add one small thing to work towards.' : `${summary.done} of ${summary.total} done`}
            {monthly && active.length > 0 ? ` · ${daysLeftInPeriod('month', today)} days left in ${periodName('month', today)}` : ''}
          </p>
        </div>
        {stars > 0 && (
          <span title="Every finished goal earns a star" aria-label={`${stars} ${stars === 1 ? 'star' : 'stars'} earned`} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-300">
            <Star className="h-3.5 w-3.5" />
            {stars}
          </span>
        )}
      </div>

      <RewardToast burst={burst} stars={stars} onDone={clear} />
      {burst && <Confetti key={burst.id} x={burst.x} y={burst.y} />}

      {isLoading ? (
        <div aria-busy="true" className="mt-4 space-y-3">
          {[0, 1, 2].map((key) => <div key={key} className="h-10 animate-pulse rounded-lg bg-zinc-100 dark:bg-white/[0.05]" />)}
        </div>
      ) : error ? (
        <div role="alert" className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-zinc-300 px-4 py-3 text-xs dark:border-white/[0.14]">
          <span className={mutedText}>{error}</span>
          <button type="button" onClick={retry} className="font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-300">Try again</button>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-200 dark:divide-white/[0.08]">
          {ordered.map((goal) =>
            form?.editing?.id === goal.id ? (
              <li key={goal.id} className="py-3">{composer(form.editing)}</li>
            ) : (
              <GoalRow
                key={goal.id}
                goal={goal}
                progress={progressOf.get(goal.id)}
                title={titleOf(goal)}
                valueText={valueText(goal, progressOf.get(goal.id))}
                today={today}
                busy={pending.has(goal.id)}
                onTick={(event) => tick(goal, event)}
                onUndo={(item) => tick(item, null, true)}
                onEdit={(item) => setFormState({ editing: item, initial: item })}
                onArchive={(item) => run(() => updateGoal(item.id, { status: 'archived' }))}
                onDelete={(item) => run(() => removeGoal(item.id))}
              />
            )
          )}
        </ul>
      )}

      {actionError && <p role="alert" className="mt-2 text-xs text-rose-500">{actionError}</p>}

      {!isLoading && !error && (form && !form.editing ? (
        <div className="mt-3">{composer(null)}</div>
      ) : !form ? (
        <button type="button" onClick={() => openNew()} className="mt-3 flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 text-sm text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-100">
          <PlusIcon className="h-4 w-4 text-sky-500" />
          {atLimit ? 'Upgrade to set more goals' : 'Add a goal'}
        </button>
      ) : null)}

      {archived.length > 0 && (
        <div className="mt-3">
          <button type="button" aria-expanded={showArchived} onClick={() => setShowArchived((value) => !value)} className={`text-xs ${mutedText} hover:underline`}>
            {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
          </button>
          {showArchived && (
            <ul className="mt-2 space-y-1.5">
              {archived.map((goal) => (
                <li key={goal.id} className="flex items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                  <span className="truncate">{titleOf(goal)}</span>
                  <span className="flex shrink-0 gap-3">
                    <button type="button" onClick={() => run(() => updateGoal(goal.id, { status: 'active' }))} className="font-medium text-sky-700 hover:underline dark:text-sky-300">Restore</button>
                    <button type="button" onClick={() => run(() => removeGoal(goal.id))} className="hover:text-rose-500">Delete</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

export default GoalsPanel
