import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '../../../utils/Icons.jsx'
import { addMonths, buildMonthGrid, formatLongDate, formatMonthTitle, fromDateKey, getWeekdayLabels, startOfMonth, todayKey } from '../../../utils/calendar'
import { addDaysToKey, weekStartKey } from '../../../utils/quickPlan'
import { preloadPlanForm } from '../../../utils/formLoaders'
import { useIsCompact } from '../../../hooks/useMediaQuery'
import { focusRing, segmentedGroup } from '../../common/controlStyles'
import { getDayPnlTone, toDateKey } from '../../../utils/tradeAnalytics'

const MAX_VISIBLE_CHIPS = 3
const ALL_WEEKLY_SECTIONS = ['levels', 'events', 'risk', 'goals', 'rules']
const WEEK_CHIPS = [
  { id: 'bias', label: 'Bias', heading: 'Bias', section: null },
  { id: 'levels', label: 'Levels', heading: 'Key levels', section: 'levels' },
  { id: 'events', label: 'Events', heading: 'Events to watch', section: 'events' },
  { id: 'risk', label: 'Risk', heading: 'Risk budget', section: 'risk' },
  { id: 'goals', label: 'Goals', heading: 'Goals', section: 'goals' },
  { id: 'rules', label: 'Rules', heading: 'Rules', section: 'rules' }
]
const TRADE_DOT = {
  long: 'bg-emerald-600 dark:bg-emerald-400',
  short: 'bg-rose-600 dark:bg-rose-400'
}
const PLAN_DOT = 'bg-sky-700 dark:bg-sky-400'

const navItem = `inline-flex h-full cursor-pointer items-center justify-center text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-600 dark:text-zinc-300 dark:hover:bg-white/[0.07] dark:hover:text-zinc-50 dark:focus-visible:ring-sky-400`

const tradeDot = (trade) => {
  const side = String(trade.side ?? trade.direction ?? '').toLowerCase()
  return trade.syncState === 'failed' ? 'bg-amber-500' : TRADE_DOT[side] ?? 'bg-sky-700 dark:bg-sky-400'
}
const hasHeading = (html, heading) => new RegExp(`<h[1-6][^>]*>\\s*${heading}\\s*</h[1-6]>`, 'i').test(String(html ?? ''))
const weekRangeText = (startKey) => {
  const start = fromDateKey(startKey)
  const end = fromDateKey(addDaysToKey(startKey, 6))
  const month = (date) => date.toLocaleDateString(undefined, { month: 'short' })
  return month(start) === month(end)
    ? `${start.getDate()} – ${end.getDate()} ${month(end)}`
    : `${start.getDate()} ${month(start)} – ${end.getDate()} ${month(end)}`
}

const weekChipBase = `inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors disabled:cursor-wait disabled:opacity-60 ${focusRing}`
const weekChipGhost = 'border-zinc-300 text-zinc-600 hover:border-zinc-400 hover:bg-zinc-900/[0.05] hover:text-zinc-900 dark:border-white/[0.14] dark:text-zinc-400 dark:hover:border-white/[0.24] dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
const weekChipFilled = 'border-emerald-700/30 bg-emerald-600/10 text-emerald-800 hover:bg-emerald-600/15 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300 dark:hover:bg-emerald-400/15'

function WeekBand({ weekStart, entries, isReadOnly, isLoading, onPlanWeek, onOpenPlan }) {
  const range = weekRangeText(weekStart)
  const entry = entries[0] ?? null
  const disabled = isReadOnly || isLoading || entry?.syncState === 'saving'

  const startPlan = (sections) => onPlanWeek(weekStart, { sections, scope: 'week' })

  return (
    <div
      role="group"
      aria-label={`This week, ${range}`}
      data-week-band
      className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-sky-500/10 bg-sky-500/[0.035] px-3 py-2 dark:border-sky-400/10 dark:bg-sky-400/[0.035] sm:flex-nowrap"
    >
      <p className="order-1 shrink-0 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
        This week <span aria-hidden="true" className="mx-0.5 text-zinc-500">·</span> <span className="tabular-nums">{range}</span>
      </p>
      <button
        type="button"
        disabled={disabled}
        aria-busy={entry?.syncState === 'saving' || undefined}
        onClick={() => (entry ? onOpenPlan(entry) : startPlan(ALL_WEEKLY_SECTIONS))}
        onPointerEnter={preloadPlanForm}
        onFocus={preloadPlanForm}
        aria-label={entry ? `Open weekly plan for ${range}` : `Plan this week, ${range}`}
        className={`order-2 ml-auto inline-flex h-7 shrink-0 cursor-pointer items-center rounded-lg bg-sky-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sky-400 dark:text-zinc-950 dark:hover:bg-sky-300 sm:order-3 sm:ml-0 ${focusRing}`}
      >
        {entry ? 'Open weekly plan' : 'Plan this week'}
      </button>
      <div
        role="group"
        aria-label="Weekly plan sections"
        className="order-3 -mx-0.5 flex w-full min-w-0 items-center gap-1.5 overflow-x-auto px-0.5 py-1 [scrollbar-width:none] sm:order-2 sm:w-auto sm:flex-1 [&::-webkit-scrollbar]:hidden"
      >
        {WEEK_CHIPS.map((chip) => {
          const filled = Boolean(entry) && hasHeading(entry.content, chip.heading)
          return (
            <button
              key={chip.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (!entry) {
                  startPlan(chip.section ? [chip.section] : [])
                  return
                }
                onOpenPlan(entry, filled ? undefined : { quickSection: chip.section ?? chip.id })
              }}
              aria-label={entry ? `${chip.label}${filled ? ' is in' : ' is not in'} this week's plan. Open weekly plan` : `Plan this week, add ${chip.label}`}
              className={`${weekChipBase} ${filled ? weekChipFilled : weekChipGhost}`}
            >
              {filled ? <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" /> : <span aria-hidden="true">+</span>}
              {chip.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function TradeChip({ trade, onOpen, large = false }) {
  const side = String(trade.side ?? trade.direction ?? '').toLowerCase()
  const label = `${trade.symbol || 'Trade'}${side ? ` · ${side === 'long' ? 'Long' : 'Short'}` : ''}`
  const isSaving = trade.syncState === 'saving'

  return (
    <button
      type="button"
      disabled={isSaving}
      onClick={(event) => {
        event.stopPropagation()
        onOpen(trade)
      }}
      title={trade.syncState === 'failed' ? `${label} (not saved)` : label}
      aria-busy={isSaving || undefined}
      className={`flex w-full min-w-0 cursor-pointer items-center overflow-hidden rounded-md border border-zinc-200 bg-zinc-100 text-left font-medium leading-none text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-200 hover:text-zinc-900 disabled:cursor-wait disabled:opacity-70 dark:border-transparent dark:bg-white/[0.08] dark:text-zinc-200 dark:hover:border-transparent dark:hover:bg-white/[0.13] dark:hover:text-zinc-50 ${large ? 'h-9 gap-2 px-3 text-xs' : 'h-6 gap-1.5 px-2 text-[11px]'} ${focusRing}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${isSaving ? 'animate-pulse bg-zinc-400' : tradeDot(trade)}`} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  )
}

function PlanChip({ entry, onOpen, large = false, isTourTarget = false }) {
  const label = `${entry.scope === 'week' ? 'Weekly · ' : ''}${entry.title || 'Untitled plan'}`
  return (
    <button
      type="button"
      disabled={entry.syncState === 'saving'}
      onClick={(event) => {
        event.stopPropagation()
        onOpen(entry)
      }}
      title={entry.syncState === 'saving' ? 'Saving plan…' : label}
      aria-busy={entry.syncState === 'saving' || undefined}
      data-tour={isTourTarget ? 'journal-plan-chip' : undefined}
      className={`flex w-full min-w-0 cursor-pointer items-center overflow-hidden rounded-md border border-sky-700/15 bg-sky-600/[0.07] text-left font-medium leading-none text-sky-900 transition-colors hover:border-sky-700/30 hover:bg-sky-600/[0.12] disabled:cursor-wait disabled:opacity-70 dark:border-sky-400/15 dark:bg-sky-400/[0.08] dark:text-sky-200 dark:hover:border-sky-400/25 dark:hover:bg-sky-400/[0.13] ${large ? 'h-9 gap-2 px-3 text-xs' : 'h-6 gap-1.5 px-2 text-[11px]'} ${focusRing}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${PLAN_DOT}`} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  )
}

function DayActionsDialog({ date, trades, plans, readOnly, isLoading, onClose, onCreateTrade, onCreatePlan, onPlanWeek, onOpenTrade, onOpenPlan }) {
  const dialogRef = useRef(null)
  const closeRef = useRef(onClose)
  const dayPlans = plans.filter((entry) => entry.scope !== 'week' && entry.date === date)
  const weeklyPlans = plans.filter((entry) => (
    entry.scope === 'week' && entry.date <= date && addDaysToKey(entry.date, 6) >= date
  ))

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    dialogRef.current?.focus({ preventScroll: true })
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closeRef.current()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  const openTrade = (trade) => {
    onClose()
    onOpenTrade(trade)
  }
  const openPlan = (entry) => {
    onClose()
    onOpenPlan(entry)
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="journal-calendar-day-title"
        className="flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl border border-zinc-300 bg-white shadow-2xl outline-none dark:border-white/[0.14] dark:bg-panel"
      >
        <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div>
            <h2 id="journal-calendar-day-title" className="text-base font-semibold tracking-[-0.03em] text-zinc-900 dark:text-zinc-100">{formatLongDate(date)}</h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Review this day or add something new.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100">
            <span aria-hidden="true">×</span>
          </button>
        </header>

        {(trades.length > 0 || dayPlans.length > 0 || weeklyPlans.length > 0) && (
          <div className="subtle-scrollbar min-h-0 space-y-4 overflow-y-auto px-5 pb-3">
            {dayPlans.length > 0 && (
              <section aria-label="Plans for this day">
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Plans</h3>
                <div className="space-y-1.5">{dayPlans.map((entry) => <PlanChip key={entry.id} entry={entry} large onOpen={openPlan} />)}</div>
              </section>
            )}
            {weeklyPlans.length > 0 && (
              <section aria-label="Weekly plans covering this day">
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Weekly plans</h3>
                <div className="space-y-1.5">{weeklyPlans.map((entry) => <PlanChip key={entry.id} entry={entry} large onOpen={openPlan} />)}</div>
              </section>
            )}
            {trades.length > 0 && (
              <section aria-label="Trades for this day">
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Trades</h3>
                <div className="space-y-1.5">{trades.map((trade) => <TradeChip key={trade.id} trade={trade} large onOpen={openTrade} />)}</div>
              </section>
            )}
          </div>
        )}

        <footer className="flex flex-wrap justify-end gap-2 border-t border-zinc-200 px-5 py-4 dark:border-white/[0.10]">
          {onPlanWeek && (
            <button type="button" onClick={() => { onClose(); onPlanWeek(weekStartKey(date)) }} disabled={readOnly || isLoading} className="h-9 rounded-lg border border-zinc-300 px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.14] dark:text-zinc-200 dark:hover:bg-white/[0.06]">
              Plan this week
            </button>
          )}
          <button type="button" onClick={() => { onClose(); onCreatePlan(date) }} disabled={readOnly || isLoading} className="h-9 rounded-lg border border-sky-700/25 bg-sky-600/[0.07] px-3 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-600/[0.13] disabled:cursor-not-allowed disabled:opacity-50 dark:border-sky-400/20 dark:bg-sky-400/[0.08] dark:text-sky-200 dark:hover:bg-sky-400/[0.14]">
            Create plan
          </button>
          <button type="button" onClick={() => { onClose(); onCreateTrade(date) }} disabled={readOnly || isLoading} className={`inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-sky-400 dark:text-zinc-950 dark:hover:bg-sky-300 ${focusRing}`}>
            <PlusIcon className="h-3 w-3" />
            Log trade
          </button>
        </footer>
      </section>
    </div>,
    document.body
  )
}

function DayCell({ day, trades, plans, pnlTone, isToday, isSelected, isExpanded, onToggleExpand, onPick, onOpenTrade, onOpenPlan, tourPlanId }) {
  const items = [...plans, ...trades]
  const visible = isExpanded ? items : items.slice(0, MAX_VISIBLE_CHIPS)
  const hiddenCount = items.length - visible.length
  const surface = pnlTone === 'positive'
    ? 'bg-emerald-600/[0.07] hover:bg-emerald-600/[0.11] dark:bg-emerald-400/[0.08] dark:hover:bg-emerald-400/[0.12]'
    : pnlTone === 'negative'
      ? 'bg-rose-600/[0.07] hover:bg-rose-600/[0.11] dark:bg-rose-400/[0.08] dark:hover:bg-rose-400/[0.12]'
      : isSelected
        ? 'bg-white shadow-card dark:bg-white/[0.08] dark:shadow-none'
        : day.inMonth
          ? 'hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.05]'
          : 'bg-zinc-900/[0.03] hover:bg-zinc-900/[0.06] dark:bg-white/[0.02] dark:hover:bg-white/[0.05]'

  return (
    <div
      onClick={() => onPick(day.key)}
      data-selected={isSelected || undefined}
      className={`group relative flex min-h-[84px] min-w-0 cursor-pointer flex-col rounded-xl p-1.5 transition-colors sm:min-h-[116px] sm:p-2 ${surface}`}
    >
      <div className="flex h-6 items-center justify-between">
        <span aria-current={isToday ? 'date' : undefined} className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${isToday ? 'bg-sky-700 text-white dark:bg-sky-400 dark:text-zinc-950' : day.inMonth ? 'text-zinc-800 dark:text-zinc-200' : 'text-zinc-600 dark:text-zinc-400'}`}>
          {day.day}
        </span>
        <span className="flex h-5 w-5 items-center justify-center rounded-md text-zinc-600 opacity-0 transition-opacity group-hover:opacity-100 dark:text-zinc-400" aria-hidden="true">
          <PlusIcon className="h-3 w-3" />
        </span>
      </div>

      <div className="mt-1.5 space-y-1">
        {visible.map((item) => item.kind === 'trade'
          ? <TradeChip key={item.id} trade={item} onOpen={onOpenTrade} />
          : <PlanChip key={item.id} entry={item} onOpen={onOpenPlan} isTourTarget={item.id === tourPlanId} />)}
        {hiddenCount > 0 && (
          <button type="button" onClick={(event) => { event.stopPropagation(); onToggleExpand(day.key) }} className="h-5 cursor-pointer rounded px-2 text-[11px] font-medium text-zinc-700 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 dark:text-zinc-400 dark:hover:text-zinc-100 dark:focus-visible:ring-sky-400">
            {isExpanded ? 'Show less' : `+${hiddenCount} more`}
          </button>
        )}
      </div>
    </div>
  )
}

function CompactDayCell({ day, trades, plans, pnlTone, isToday, isSelected, onPick }) {
  const items = [...plans, ...trades]
  const surface = pnlTone === 'positive'
    ? 'bg-emerald-600/[0.07] active:bg-emerald-600/[0.12] dark:bg-emerald-400/[0.08] dark:active:bg-emerald-400/[0.12]'
    : pnlTone === 'negative'
      ? 'bg-rose-600/[0.07] active:bg-rose-600/[0.12] dark:bg-rose-400/[0.08] dark:active:bg-rose-400/[0.12]'
      : isSelected
        ? 'bg-white shadow-card dark:bg-white/[0.08] dark:shadow-none'
        : day.inMonth ? 'active:bg-zinc-900/[0.08] dark:active:bg-white/[0.08]' : 'bg-zinc-900/[0.03] dark:bg-white/[0.02]'

  return (
    <button
      type="button"
      onClick={() => onPick(day.key)}
      data-selected={isSelected || undefined}
      aria-label={`${day.key}${items.length ? `, ${items.length} journal items` : ''}`}
      aria-current={isToday ? 'date' : undefined}
      className={`flex h-[52px] min-w-0 cursor-pointer flex-col items-center rounded-lg pt-1 transition-colors ${surface} ${focusRing}`}
    >
      <span className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums ${isToday ? 'bg-sky-700 text-white dark:bg-sky-400 dark:text-zinc-950' : day.inMonth ? 'text-zinc-800 dark:text-zinc-200' : 'text-zinc-600 dark:text-zinc-400'}`}>
        {day.day}
      </span>
      <span aria-hidden="true" className="mt-1 flex h-2 items-center justify-center gap-[3px]">
        {items.slice(0, 3).map((item) => (
          <span key={item.id} className={`h-1.5 w-1.5 rounded-full ${item.kind === 'trade' ? tradeDot(item) : PLAN_DOT}`} />
        ))}
        {items.length > 3 && <span className="text-[9px] font-semibold leading-none text-zinc-700 dark:text-zinc-300">+{items.length - 3}</span>}
      </span>
    </button>
  )
}

function WeekPlans({ plans, onOpenPlan, tourPlanId }) {
  if (plans.length === 0) return null
  return (
    <div className="space-y-1 pb-1">
      {plans.map((entry) => (
        <button
          key={entry.id}
          type="button"
          disabled={entry.syncState === 'saving'}
          onClick={() => onOpenPlan(entry)}
          title={entry.title}
          data-tour={entry.id === tourPlanId ? 'journal-plan-chip' : undefined}
          className={`flex h-6 w-full min-w-0 cursor-pointer items-center gap-2 overflow-hidden rounded-md px-2 text-left text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-900/[0.06] disabled:cursor-wait disabled:opacity-70 dark:text-zinc-300 dark:hover:bg-white/[0.08] ${focusRing}`}
        >
          <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${PLAN_DOT}`} />
          <span className="shrink-0 text-zinc-500 dark:text-zinc-400">Weekly</span>
          <span className="min-w-0 flex-1 truncate">{entry.title || 'Untitled plan'}</span>
        </button>
      ))}
    </div>
  )
}

function JournalCalendar({
  trades,
  plans = [],
  selectedDate = null,
  isReadOnly = false,
  isPlansLoading = false,
  onPickDate,
  onCreateTrade,
  onCreatePlan,
  onPlanWeek,
  onOpenTrade,
  onOpenPlan,
  headerHint,
  tourPlanId = null
}) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [heatmapOn, setHeatmapOn] = useState(() => {
    try { return window.localStorage.getItem('tradecommit:journal-calendar-heatmap') === '1' } catch { return false }
  })
  const [expandedDay, setExpandedDay] = useState(null)
  const [dialogDate, setDialogDate] = useState(null)
  const isCompact = useIsCompact()
  const days = useMemo(() => buildMonthGrid(month), [month])
  const weekdays = useMemo(() => getWeekdayLabels(), [])
  const today = todayKey()

  const tradesByDate = useMemo(() => {
    const map = new Map()
    const ordered = [...trades].sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
    for (const trade of ordered) {
      const key = toDateKey(trade.date)
      if (!key) continue
      if (!map.has(key)) map.set(key, [])
      map.get(key).push({ ...trade, kind: 'trade' })
    }
    return map
  }, [trades])

  const plansByDate = useMemo(() => {
    const map = new Map()
    for (const plan of plans) {
      if (plan.scope === 'week') continue
      if (!map.has(plan.date)) map.set(plan.date, [])
      map.get(plan.date).push({ ...plan, kind: 'plan' })
    }
    for (const entries of map.values()) entries.sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
    return map
  }, [plans])

  const weeklyPlansByDate = useMemo(() => {
    const map = new Map()
    for (const plan of plans) {
      if (plan.scope !== 'week') continue
      if (!map.has(plan.date)) map.set(plan.date, [])
      map.get(plan.date).push(plan)
    }
    return map
  }, [plans])

  const pnlByDate = useMemo(() => {
    if (!heatmapOn) return new Map()
    const totals = new Map()
    for (const [key, dayTrades] of tradesByDate.entries()) {
      const tone = getDayPnlTone(dayTrades)
      if (tone) totals.set(key, tone)
    }
    return totals
  }, [heatmapOn, tradesByDate])

  const goToMonth = (next) => {
    setExpandedDay(null)
    setMonth(next)
  }
  const pickDate = (key) => {
    setDialogDate(key)
    onPickDate?.(key)
  }
  const closeDialog = () => setDialogDate(null)
  const openTrade = (trade) => { closeDialog(); onOpenTrade(trade) }
  const openPlan = (plan, options) => { closeDialog(); onOpenPlan(plan, options) }
  const handleCreateTrade = (date) => { closeDialog(); onCreateTrade(date) }
  const handleCreatePlan = (date) => { closeDialog(); onCreatePlan(date) }
  const handlePlanWeek = (weekStart, options) => { closeDialog(); onPlanWeek(weekStart, options) }
  const currentWeekStart = weekStartKey(today)
  const currentWeekPlans = weeklyPlansByDate.get(currentWeekStart) ?? []
  const dialogTrades = dialogDate ? (tradesByDate.get(dialogDate) ?? []) : []
  const dialogPlans = dialogDate
    ? [...(plansByDate.get(dialogDate) ?? []), ...plans.filter((entry) => entry.scope === 'week' && entry.date <= dialogDate && addDaysToKey(entry.date, 6) >= dialogDate)]
    : []

  return (
    <section aria-label="Journal calendar" className="tc-surface rounded-2xl border border-zinc-200 bg-white/70 p-3 shadow-card sm:p-5 dark:border-zinc-800 dark:bg-white/[0.035] dark:shadow-none">
      <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <h2 aria-live="polite" className="text-lg font-semibold leading-8 tracking-tight text-zinc-900 dark:text-zinc-50">{formatMonthTitle(month)}</h2>
          {headerHint}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={heatmapOn}
            title="Tint days by realized P&L"
            onClick={() => {
              setHeatmapOn((current) => {
                const next = !current
                try { window.localStorage.setItem('tradecommit:journal-calendar-heatmap', next ? '1' : '0') } catch { /* storage can be unavailable */ }
                return next
              })
            }}
            className="group inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:bg-zinc-100 focus-visible:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100 dark:focus-visible:bg-white/[0.06] dark:focus-visible:text-zinc-100"
          >
            <span aria-hidden="true" className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition-colors duration-150 ${heatmapOn ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-zinc-300 dark:bg-zinc-600'}`}>
              <span className={`absolute left-0.5 h-2.5 w-2.5 rounded-full shadow-sm transition-transform duration-150 ${heatmapOn ? 'translate-x-2.5 bg-white dark:bg-zinc-900' : 'translate-x-0 bg-white dark:bg-zinc-200'}`} />
            </span>
            <span className={heatmapOn ? 'text-zinc-900 dark:text-zinc-100' : ''}>Heatmap</span>
          </button>
          <div role="group" aria-label="Change month" className={segmentedGroup}>
            <button type="button" onClick={() => goToMonth(addMonths(month, -1))} aria-label="Previous month" title="Previous month" className={`${navItem} w-9`}>
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => goToMonth(startOfMonth(new Date()))} className={`${navItem} border-x border-zinc-300 px-3.5 dark:border-white/[0.14]`}>
              Today
            </button>
            <button type="button" onClick={() => goToMonth(addMonths(month, 1))} aria-label="Next month" title="Next month" className={`${navItem} w-9`}>
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <WeekBand
        weekStart={currentWeekStart}
        entries={currentWeekPlans}
        isReadOnly={isReadOnly}
        isLoading={isPlansLoading}
        onPlanWeek={handlePlanWeek}
        onOpenPlan={openPlan}
      />

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {weekdays.map((label) => (
          <div key={label} className="pb-2 text-center text-[11px] font-medium uppercase leading-4 tracking-wider text-zinc-600 dark:text-zinc-400">
            {isCompact ? label.charAt(0) : label}
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        {Array.from({ length: days.length / 7 }, (_, weekIndex) => {
          const week = days.slice(weekIndex * 7, weekIndex * 7 + 7)
          const weekStart = week[0]?.key
          const isCurrentWeek = weekStart === currentWeekStart
          return (
            <div
              key={weekStart}
              data-current-week={isCurrentWeek || undefined}
              className={`space-y-1 rounded-xl ${isCurrentWeek ? 'bg-sky-500/[0.035] ring-1 ring-sky-500/15 dark:bg-sky-400/[0.04] dark:ring-sky-400/20' : ''}`}
            >
              <WeekPlans plans={weeklyPlansByDate.get(weekStart) ?? []} onOpenPlan={openPlan} tourPlanId={tourPlanId} />
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {week.map((day) => {
                  const dayTrades = tradesByDate.get(day.key) ?? []
                  const dayPlans = plansByDate.get(day.key) ?? []
                  return isCompact ? (
                    <CompactDayCell
                      key={day.key}
                      day={day}
                      trades={dayTrades}
                      plans={dayPlans}
                      pnlTone={pnlByDate.get(day.key) ?? null}
                      isToday={day.key === today}
                      isSelected={day.key === selectedDate}
                      onPick={pickDate}
                    />
                  ) : (
                    <DayCell
                      key={day.key}
                      day={day}
                      trades={dayTrades}
                      plans={dayPlans}
                      pnlTone={pnlByDate.get(day.key) ?? null}
                      isToday={day.key === today}
                      isSelected={day.key === selectedDate}
                      isExpanded={expandedDay === day.key}
                      onToggleExpand={(key) => setExpandedDay((current) => (current === key ? null : key))}
                      onPick={pickDate}
                      onOpenTrade={openTrade}
                      onOpenPlan={openPlan}
                      tourPlanId={tourPlanId}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {dialogDate && (
        <DayActionsDialog
          date={dialogDate}
          trades={dialogTrades}
          plans={dialogPlans}
          readOnly={isReadOnly}
          isLoading={isPlansLoading}
          onClose={closeDialog}
          onCreateTrade={handleCreateTrade}
          onCreatePlan={handleCreatePlan}
          onPlanWeek={handlePlanWeek}
          onOpenTrade={openTrade}
          onOpenPlan={openPlan}
        />
      )}
    </section>
  )
}

export default JournalCalendar
