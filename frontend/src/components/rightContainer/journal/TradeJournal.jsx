import { Suspense, lazy, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import JournalCalendar from './JournalCalendar'
import TradeCard from './TradeCard'
import TradeTable from './TradeTable'
import TradeViewToggle from './TradeViewToggle'
import DateRangeFilter from './DateRangeFilter'
import JournalActionsMenu from './JournalActionsMenu'
import MentorOrb from './MentorOrb'
import MentorUnlockBadge from './MentorUnlockBadge'
import { useMentorProgress } from '../../../hooks/useMentorProgress'
import { useProfile } from '../../../hooks/useProfile'
import { GUIDE_CHANGE_EVENT, getGuideState, isGuideFinished } from '../../../utils/onboardingGuide'
import { CalendarNudge, EmptyWorkspace, FirstTradeCard } from '../../onboarding/GetStarted'
import { ALL_TIME, describeRangeInline, isRangeActive, limitDateRange } from '../../../utils/dateRange'
import { openUpgrade } from '../../../utils/upgrade'
import { filterTradesByDate, sortTradesNewestFirst, toDateKey } from '../../../utils/tradeAnalytics'
import { DEFAULT_CURRENCY } from '../../../utils/currencies'
import { evaluateDay, hasGuardrails } from '../../../utils/guardrails'
import { getGuardrailDateFilter, setGuardrailDateFilter, subscribeGuardrailDate } from '../../../utils/guardrailDateFilter'
import { buildTemplateFields, hasJournalContext } from '../../../utils/customFields'
import { isRichTextEmpty } from '../../../utils/richText'
import { buildFieldChoices, collectCustomFieldOptions, resolveCardFields } from '../../../utils/tradeCardFields'
import { useTradeCardFields } from '../../../hooks/useTradeCardFields'
import { useTradeView } from '../../../hooks/useTradeView'
import { useJournalPlans } from '../../../hooks/useJournalPlans'
import { CalendarIcon, SlidersIcon } from '../../../utils/Icons.jsx'
import { loadPlanForm, loadTradeForm, preloadTradeForm, preloadPlanForm } from '../../../utils/formLoaders'
import { clearFormDraft, readFormDraft, writeFormDraft } from '../../../utils/formDraftStorage'
import { savedToastText } from '../../../utils/quickLog'
import { showToast, updateToast } from '../../../utils/toastStore'
import { journalContext as JournalStateContext } from '../../../context/Context'
import { getCarryForward } from '../../../services/aiRangeReviewApi'
import { todayKey } from '../../../utils/calendar'
import { weekStartKey } from '../../../utils/quickPlan'
import DialogSkeleton from '../../common/DialogSkeleton'

// loaded on demand so the first paint ships less JavaScript
const TradeForm = lazy(loadTradeForm)
const PlanForm = lazy(loadPlanForm)
const TradeAnalysis = lazy(() => import('./TradeAnalysis'))
const JournalContextDialog = lazy(() => import('./JournalContextDialog'))
const AutoLogDialog = lazy(() => import('./AutoLogDialog'))
const ExportJournalDialog = lazy(() => import('./ExportJournalDialog'))
const ImportTradesDialog = lazy(() => import('./import/ImportTradesDialog'))
// the mentor is reachable from every tab, so its code is warmed up when the orb is hovered or focused
const loadAiMentor = () => import('./AiMentorDialog')
const AiMentorDialog = lazy(loadAiMentor)

const VIEWS = [
  { id: 'trades', label: 'Trades', path: '/' },
  { id: 'calendar', label: 'Calendar', path: '/calendar' },
  { id: 'analysis', label: 'Analysis', path: '/analysis' }
]

const tradeFormDraftKey = (journalId, tradeId) => `tradecommit:trade-form-draft:${journalId}:${tradeId ?? 'new'}`

function AnalysisLoading() {
  return (
    <div
      aria-busy="true"
      className="tc-surface rounded-2xl border border-zinc-300 bg-white shadow-card dark:border-white/[0.12] dark:bg-panel dark:shadow-none"
    >
      <span role="status" className="sr-only">Loading analysis…</span>
      <div aria-hidden="true" className="p-5 pb-3 sm:p-6 sm:pb-4">
        <div className="h-3 w-16 animate-pulse rounded bg-zinc-200 dark:bg-white/[0.08]" />
        <div className="mt-2 h-8 w-32 animate-pulse rounded bg-zinc-200 dark:bg-white/[0.08]" />
        <div className="mt-2 h-3 w-40 animate-pulse rounded bg-zinc-100 dark:bg-white/[0.05]" />
      </div>
      <div aria-hidden="true" className="px-3 pb-4 sm:px-4">
        <div className="h-52 animate-pulse rounded-xl bg-zinc-100 dark:bg-white/[0.04]" />
      </div>
      <div aria-hidden="true" className="grid grid-cols-2 gap-6 border-t border-zinc-300 p-5 sm:grid-cols-3 sm:p-6 md:grid-cols-5 dark:border-white/[0.12]">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index}>
            <div className="h-3 w-20 animate-pulse rounded bg-zinc-100 dark:bg-white/[0.05]" />
            <div className="mt-2 h-6 w-24 animate-pulse rounded bg-zinc-200 dark:bg-white/[0.08]" />
            <div className="mt-2 h-3 w-28 animate-pulse rounded bg-zinc-100 dark:bg-white/[0.05]" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="grid gap-x-12 gap-y-6 border-t border-zinc-300 p-5 sm:p-6 md:grid-cols-2 dark:border-white/[0.12]">
        {[0, 1].map((group) => (
          <div key={group}>
            <div className="mb-3 h-3 w-24 animate-pulse rounded bg-zinc-100 dark:bg-white/[0.05]" />
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="flex justify-between border-b border-zinc-200 py-3 dark:border-white/[0.06]">
                <div className="h-3 w-28 animate-pulse rounded bg-zinc-100 dark:bg-white/[0.05]" />
                <div className="h-3 w-16 animate-pulse rounded bg-zinc-200 dark:bg-white/[0.08]" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function TradeJournal({ view = 'trades', journal, journals = [], onImportTrades, onOpenJournal, onAddTrade, onUpdateTrade, onDeleteTrade, onUploadTradeImage, onSaveContext, onRetryTrade, onDiscardTrade, onOpenCreateForm, demoConfig = null }) {
  const journalCtx = useContext(JournalStateContext)
  // locked on Free: viewable and exportable, never editable (the API enforces this too and answers 403 PLAN_LIMIT)
  const isReadOnly = journal?.readOnly === true
  const tradeFormStateKey = journal?.id ? `tradecommit:open-trade-form:${journal.id}` : null
  const contextFormStateKey = journal?.id ? `tradecommit:open-context-form:${journal.id}` : null
  const planFormStateKey = journal?.id ? `tradecommit:open-journal-plan-form:${journal.id}` : null
  const [restoredTradeForm] = useState(() => readFormDraft(tradeFormStateKey))
  const [isFormOpen, setIsFormOpen] = useState(() =>
    Boolean(restoredTradeForm && (!restoredTradeForm.tradeId || journal?.trades?.some((trade) => trade.id === restoredTradeForm.tradeId)))
  )
  const [editingTrade, setEditingTrade] = useState(() =>
    restoredTradeForm?.tradeId ? journal?.trades?.find((trade) => trade.id === restoredTradeForm.tradeId) ?? null : null
  )
  const autosavedTradeIdRef = useRef(null)
  const tradeFormSessionRef = useRef(0)
  const autosavedPlanIdRef = useRef(null)
  const planFormSessionRef = useRef(0)
  const navigate = useNavigate()
  // date picked on the calendar for a new trade (null = form opens on today)
  const [newTradeDate, setNewTradeDate] = useState(() => restoredTradeForm?.date ?? null)
  const [range, setRange] = useState(ALL_TIME)
  const previousViewRef = useRef(view)
  useEffect(() => {
    if (previousViewRef.current === 'analysis' && view === 'trades') setRange(ALL_TIME)
    previousViewRef.current = view
  }, [view])
  const [isContextOpen, setIsContextOpen] = useState(() => readFormDraft(contextFormStateKey)?.open === true)
  const [planFormState, setPlanFormState] = useState(() => readFormDraft(planFormStateKey))
  const { entries: plans, isLoading: arePlansLoading, error: planError, addEntry, updateEntry, removeEntry, uploadImage } = useJournalPlans(demoConfig ? null : journal?.id)
  const [carryForward, setCarryForward] = useState(null)
  const [isAutoLogOpen, setIsAutoLogOpen] = useState(false)
  const [isExportOpen, setIsExportOpen] = useState(false)
  const [isImportOpen, setIsImportOpen] = useState(false)
  const { profile } = useProfile()
  const [, setGuideStateVersion] = useState(0)
  const importHintKey = journal?.id ? `tradecommit:import-hint:${journal.id}` : null
  const [isImportHintDismissed, setIsImportHintDismissed] = useState(() =>
    !importHintKey || window.localStorage.getItem(importHintKey) === '1'
  )
  const showImportHint = Boolean(
    journal?.createdInSession &&
    profile?.username &&
    isGuideFinished(getGuideState(profile.username)) &&
    !isImportHintDismissed &&
    (journal?.trades?.length ?? 0) === 0 &&
    onImportTrades &&
    !isReadOnly
  )

  useEffect(() => {
    const username = profile?.username?.toLowerCase()
    if (!username) return undefined

    const refreshGuideState = (event) => {
      if (event.type === GUIDE_CHANGE_EVENT && event.detail?.username !== username) return
      setGuideStateVersion((version) => version + 1)
    }

    window.addEventListener(GUIDE_CHANGE_EVENT, refreshGuideState)
    window.addEventListener('storage', refreshGuideState)
    return () => {
      window.removeEventListener(GUIDE_CHANGE_EVENT, refreshGuideState)
      window.removeEventListener('storage', refreshGuideState)
    }
  }, [profile?.username])
  const [isMentorOpen, setIsMentorOpen] = useState(false)
  const [isMentorMounted, setIsMentorMounted] = useState(false)
  const [hasReadyMentorReview, setHasReadyMentorReview] = useState(false)
  const isMentorOpenRef = useRef(false)

  const openMentor = useCallback(() => {
    isMentorOpenRef.current = true
    setHasReadyMentorReview(false)
    setIsMentorMounted(true)
    setIsMentorOpen(true)
    demoConfig?.onMentorOpenChange?.(true)
  }, [demoConfig])

  const closeMentor = useCallback(() => {
    isMentorOpenRef.current = false
    setIsMentorOpen(false)
    demoConfig?.onMentorOpenChange?.(false)
  }, [demoConfig])

  const handleMentorReviewReady = useCallback(() => {
    if (!isMentorOpenRef.current) setHasReadyMentorReview(true)
  }, [])

  const dismissImportHint = () => {
    if (importHintKey) window.localStorage.setItem(importHintKey, '1')
    setIsImportHintDismissed(true)
  }

  useEffect(() => {
    if (isFormOpen) writeFormDraft(tradeFormStateKey, { tradeId: editingTrade?.id ?? null, date: newTradeDate })
    else clearFormDraft(tradeFormStateKey)
  }, [tradeFormStateKey, isFormOpen, editingTrade, newTradeDate])

  useEffect(() => {
    if (isContextOpen) writeFormDraft(contextFormStateKey, { open: true })
    else clearFormDraft(contextFormStateKey)
  }, [contextFormStateKey, isContextOpen])

  useEffect(() => {
    if (!planFormState) {
      clearFormDraft(planFormStateKey)
      return
    }
    writeFormDraft(planFormStateKey, {
      open: true,
      entryId: planFormState.entry?.id ?? planFormState.entryId ?? null,
      date: planFormState.date ?? planFormState.entry?.date ?? null,
      ...(planFormState.scope === 'week' ? { scope: 'week', sections: planFormState.sections ?? [] } : {}),
      ...(planFormState.quickSection ? { quickSection: planFormState.quickSection } : {})
    })
  }, [planFormStateKey, planFormState])

  useEffect(() => {
    if (!journal?.id || demoConfig) return undefined
    let cancelled = false
    getCarryForward(journal.id)
      .then((response) => { if (!cancelled) setCarryForward(response?.commitment ?? null) })
      .catch((error) => {
        if (!cancelled) console.error('Could not load the mentor carry-forward hint:', error)
      })
    return () => { cancelled = true }
  }, [journal?.id, demoConfig])

  // Start loading the form as soon as the journal is mounted, so an immediate first click is ready.
  useEffect(() => {
    preloadTradeForm()
  }, [])

  const allTrades = journal?.trades
  const completedTrades = useMemo(() => (allTrades ?? []).filter((trade) => !trade.isDraft), [allTrades])
  const currentPlan = planFormState?.entry ?? plans.find((entry) => entry.id === planFormState?.entryId) ?? null
  const planDraftKey = journal?.id
    ? `tradecommit:plan-form-draft:${journal.id}:${currentPlan?.id ?? planFormState?.entryId ?? 'new'}`
    : null
  // trades that reached the server (not still saving or failed): drives the unlock progress on the mentor orb
  const savedTradeCount = useMemo(() => completedTrades.filter((trade) => !trade.syncState).length, [completedTrades])
  const { progress: mentorProgress, celebrate: celebrateMentor } = useMentorProgress(savedTradeCount, demoConfig?.mentorProgress ?? null)
  // the mentor's "All trades" period starts at this journal's first trade
  const earliestTradeDate = useMemo(() => {
    let earliest = null
    for (const trade of completedTrades) {
      if (trade.syncState) continue
      const key = toDateKey(trade.date)
      if (key && (!earliest || key < earliest)) earliest = key
    }
    return earliest
  }, [completedTrades])
  // newest first, so a trade you just logged is the first card
  const guardrailFilter = useSyncExternalStore(subscribeGuardrailDate, getGuardrailDateFilter)
  const guardrailDate = journal?.id && guardrailFilter.journalId === journal.id ? guardrailFilter.dateKey : null
  const visibleTrades = useMemo(
    () => sortTradesNewestFirst(guardrailDate ? (allTrades ?? []).filter((trade) => toDateKey(trade.date) === guardrailDate) : filterTradesByDate(allTrades ?? [], range)),
    [allTrades, range, guardrailDate]
  )
  const visibleCompletedTrades = useMemo(() => filterTradesByDate(completedTrades, range), [completedTrades, range])
  const analyticsDays = profile?.entitlements?.analyticsDays
  const analyticsRange = useMemo(
    () => limitDateRange(range, analyticsDays),
    [analyticsDays, range]
  )
  const analysisTrades = useMemo(
    () => filterTradesByDate(completedTrades, analyticsRange),
    [analyticsRange, completedTrades]
  )

  // new trades start with the journal's default properties, plus any extras from the most recent trade
  const journalContext = journal?.context
  const templateFields = useMemo(() => buildTemplateFields(journalContext, completedTrades), [journalContext, completedTrades])
  const findContextTagField = (fieldKey, label) => {
    const attributes = journalContext?.attributes ?? []
    const keyMatch = attributes.find((field) => field.key === fieldKey && field.type === 'multiSelect')
    if (keyMatch) return keyMatch
    const normalizedLabel = String(label ?? '').trim().toLowerCase()
    return attributes.find((field) => (
      field.type === 'multiSelect' && String(field.label ?? '').trim().toLowerCase() === normalizedLabel
    ))
  }
  const saveContextAttributes = async (attributes, applyToExisting = true) => {
    if (!onSaveContext) throw new Error("Could not update this journal's shared tags.")
    await onSaveContext(journal.id, { ...journalContext, attributes }, { applyToExisting, mode: journal.mode })
  }
  const handleCreateTag = async (fieldKey, label, tag) => {
    const target = findContextTagField(fieldKey, label)
    if (!target) return false
    if (target.options?.some((option) => option.toLowerCase() === tag.toLowerCase())) return true
    const attributes = journalContext?.attributes ?? []
    const nextAttributes = attributes.map((field) => field.key === target.key
      ? { ...field, options: [...(field.options ?? []), tag] }
      : field)
    await saveContextAttributes(nextAttributes, false)
    return true
  }
  const handleDeleteTag = async (fieldKey, label, tag) => {
    const attributes = journalContext?.attributes ?? []
    const target = findContextTagField(fieldKey, label)
    if (!target?.options?.includes(tag)) return false
    const nextAttributes = attributes.map((field) => field.key === target.key
      ? {
          ...field,
          options: (field.options ?? []).filter((option) => option !== tag),
          value: (Array.isArray(field.value) ? field.value : []).filter((value) => value !== tag)
        }
      : field)
    await saveContextAttributes(nextAttributes)
    return true
  }

  // the details (max 3) a trade chip shows when hovered: edited with the pencil on the chip, remembered in this browser
  const [cardFieldIds, setCardFieldIds] = useTradeCardFields()
  // table (default) or cards, remembered in this browser
  const [tradeLayout, setTradeLayout] = useTradeView()
  const customFieldOptions = useMemo(() => collectCustomFieldOptions(completedTrades, journalContext?.attributes ?? []), [completedTrades, journalContext])
  const cardFields = useMemo(() => resolveCardFields(cardFieldIds, customFieldOptions), [cardFieldIds, customFieldOptions])
  // everything the trade form has, offered by the pencil on every chip (one shared choice for all of them)
  const fieldChoices = useMemo(() => buildFieldChoices(customFieldOptions), [customFieldOptions])

  const handleOpenNewTrade = (date = null) => {
    if (isReadOnly) return
    tradeFormSessionRef.current += 1
    autosavedTradeIdRef.current = null
    clearFormDraft(tradeFormDraftKey(journal.id, null))
    const selectedDate = typeof date === 'string' ? date : null
    writeFormDraft(tradeFormStateKey, { open: true, tradeId: null, date: selectedDate })
    setEditingTrade(null)
    setNewTradeDate(selectedDate)
    setIsFormOpen(true)
  }

  const handleOpenEditTrade = (trade) => {
    if (isReadOnly) return
    if (trade.syncState) return // still saving, or failed: use the card's Retry / Discard instead
    const newTradeDraftKey = tradeFormDraftKey(journal.id, null)
    const newTradeDraft = readFormDraft(newTradeDraftKey)
    if (newTradeDraft?.clientMutationId && newTradeDraft.clientMutationId === trade.clientMutationId) {
      writeFormDraft(tradeFormDraftKey(journal.id, trade.id), newTradeDraft)
      clearFormDraft(newTradeDraftKey)
    }
    tradeFormSessionRef.current += 1
    autosavedTradeIdRef.current = null
    writeFormDraft(tradeFormStateKey, { open: true, tradeId: trade.id, date: null })
    setEditingTrade(trade)
    setIsFormOpen(true)
  }

  const handleCloseForm = () => {
    tradeFormSessionRef.current += 1
    autosavedTradeIdRef.current = null
    clearFormDraft(tradeFormStateKey)
    setEditingTrade(null)
    setNewTradeDate(null)
    setIsFormOpen(false)
  }

  const handleOpenPlanEntry = (entry, options = {}) => {
    if (isReadOnly || entry.syncState) return
    planFormSessionRef.current += 1
    autosavedPlanIdRef.current = entry.id
    const next = {
      entry,
      entryId: entry.id,
      formKey: entry.id,
      date: entry.date,
      ...(options.quickSection ? { quickSection: options.quickSection } : {})
    }
    writeFormDraft(planFormStateKey, {
      open: true,
      entryId: entry.id,
      date: entry.date,
      ...(options.quickSection ? { quickSection: options.quickSection } : {})
    })
    setPlanFormState(next)
  }

  const handleCreatePlan = (date = todayKey(), options = {}) => {
    if (isReadOnly || !journal?.id || isJournalPending) return
    planFormSessionRef.current += 1
    autosavedPlanIdRef.current = null
    const next = {
      formKey: `new-${options.scope === 'week' ? 'week-' : ''}${date}`,
      date,
      ...(options.scope === 'week' ? { scope: 'week', sections: options.sections ?? [] } : {}),
      ...(options.quickSection ? { quickSection: options.quickSection } : {})
    }
    writeFormDraft(planFormStateKey, { open: true, ...next })
    setPlanFormState(next)
  }

  const handlePlanWeek = (date, options = {}) => {
    const weekStart = weekStartKey(date)
    const existing = plans.filter((entry) => entry.scope === 'week' && entry.date === weekStart)
    if (existing.length > 0) handleOpenPlanEntry(existing[0], options)
    else handleCreatePlan(weekStart, { ...options, scope: 'week' })
  }

  const handlePlanToday = () => {
    if (demoConfig?.onPlanToday) {
      demoConfig.onPlanToday()
      return
    }
    if (arePlansLoading || planError) return
    const todaysPlans = plans.filter((entry) => entry.scope !== 'week' && entry.date === todayKey())
    if (todaysPlans.length > 0) handleOpenPlanEntry(todaysPlans[0])
    else handleCreatePlan(todayKey())
  }

  const handleClosePlanForm = () => {
    planFormSessionRef.current += 1
    clearFormDraft(planFormStateKey)
    autosavedPlanIdRef.current = null
    setPlanFormState(null)
  }

  const handleSubmitPlan = async (values, prepare) => {
    const entryId = currentPlan?.id ?? autosavedPlanIdRef.current
    if (entryId) return updateEntry(entryId, values, prepare)
    const session = planFormSessionRef.current
    const saved = await addEntry(values, prepare)
    if (session === planFormSessionRef.current) {
      const newPlanDraft = readFormDraft(planDraftKey)
      if (newPlanDraft?.clientMutationId && newPlanDraft.clientMutationId === saved.clientMutationId) {
        writeFormDraft(`tradecommit:plan-form-draft:${journal.id}:${saved.id}`, newPlanDraft)
        clearFormDraft(planDraftKey)
      }
      autosavedPlanIdRef.current = saved.id
      setPlanFormState((current) => current ? { ...current, entryId: saved.id, entry: saved } : current)
    }
    return saved
  }

  const handleOpenContext = () => {
    if (isReadOnly) return
    writeFormDraft(contextFormStateKey, { open: true })
    setIsContextOpen(true)
    demoConfig?.onContextOpenChange?.(true)
  }

  const handleCloseContext = () => {
    clearFormDraft(contextFormStateKey)
    clearFormDraft(`tradecommit:context-form-draft:${journal.id}`)
    setIsContextOpen(false)
    demoConfig?.onContextOpenChange?.(false)
  }

  // The form closes right away. The card shows up (or updates) immediately and the save finishes in the
  // background; if it fails, the card offers Retry / Discard. `options.prepare` finishes screenshot uploads.
  const handleSubmitTrade = (trade, options = {}) => {
    if (editingTrade) return onUpdateTrade(journal.id, editingTrade.id, trade, options)
    if (autosavedTradeIdRef.current) return onUpdateTrade(journal.id, autosavedTradeIdRef.current, trade, options)
    dismissImportHint()
    // Quick Log keeps the form open, so the person needs to hear when the trade really reached the server:
    // `onSaved` runs on confirmed persistence only (not on the optimistic card). With Quick Log off nothing changes.
    const { quickLog, ...pipeline } = options
    if (!quickLog) {
      if (!options.autoSave) return onAddTrade(journal.id, trade, options)
      const session = tradeFormSessionRef.current
      return onAddTrade(journal.id, trade, {
        ...pipeline,
        onSaved: (saved) => {
          if (session === tradeFormSessionRef.current) {
            autosavedTradeIdRef.current = saved.id
            const newTradeDraftKey = tradeFormDraftKey(journal.id, null)
            const newTradeDraft = readFormDraft(newTradeDraftKey)
            if (newTradeDraft?.clientMutationId && newTradeDraft.clientMutationId === saved.clientMutationId) {
              writeFormDraft(tradeFormDraftKey(journal.id, saved.id), newTradeDraft)
              clearFormDraft(newTradeDraftKey)
            }
            options.onSaved?.(saved)
          }
        }
      })
    }
    const symbol = savedToastText(trade.symbol).detail
    const toastId = showToast({ message: 'Saving trade...', detail: symbol, tone: 'pending', duration: null })
    const finishToast = (toast) => {
      if (!updateToast(toastId, toast)) showToast(toast)
    }
    const saveOptions = {
      ...pipeline,
      onSaved: (saved) => finishToast(savedToastText(saved?.symbol || trade.symbol)),
    }
    const showFailure = () => finishToast({ message: "Couldn't save trade", detail: symbol, tone: 'error' })

    try {
      return Promise.resolve(onAddTrade(journal.id, trade, saveOptions)).then((saved) => {
        if (!saved) showFailure()
        return saved
      }, (error) => {
        showFailure()
        throw error
      })
    } catch (error) {
      showFailure()
      throw error
    }
  }

  if (!journal) {
    return <EmptyWorkspace onCreate={onOpenCreateForm} />
  }

  if (journal.syncState === 'saving') {
    return (
      <section aria-busy="true" className="rounded-xl border border-zinc-200 bg-white/75 p-6 shadow-card dark:border-white/[0.10] dark:bg-panel/75 dark:shadow-none">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-700 dark:border-white/20 dark:border-t-zinc-200" />
          <div>
            <p role="status" className="text-sm font-medium text-zinc-800 dark:text-zinc-100">Creating {journal.name}…</p>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">Your journal will be ready in a moment.</p>
          </div>
        </div>
      </section>
    )
  }

  const currency = journal.currency ?? DEFAULT_CURRENCY
  const isJournalPending = Boolean(journal.syncState) || String(journal.id).startsWith('pending-')
  const hasJournalStrategy = !isRichTextEmpty(journal.context?.strategy?.trim())
  const isAutoLogActive = Boolean(journal.autoLog?.enabled)
  const isFiltered = isRangeActive(range)
  const draftCount = (allTrades ?? []).filter((trade) => trade.isDraft && !trade.syncState).length
  const guardrailDayLabel = guardrailDate
    ? new Date(...guardrailDate.split('-').map((part, index) => (index === 1 ? Number(part) - 1 : Number(part)))).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : ''
  const guardrailDay = guardrailDate && hasGuardrails(journal.guardrails)
    ? evaluateDay(visibleTrades, journal.guardrails, currency)
    : null
  const guardrailTradeCount = visibleTrades.filter((trade) => !trade.isDraft).length
  const subtitle = guardrailDate
    ? `${guardrailTradeCount} trade${guardrailTradeCount === 1 ? '' : 's'} on ${guardrailDayLabel}`
    : isFiltered
    ? `${visibleCompletedTrades.length} of ${completedTrades.length} trades, ${describeRangeInline(range)}${draftCount ? ` · ${draftCount} draft${draftCount === 1 ? '' : 's'}` : ''}`
    : `Trades in ${journal.name} (${currency})${draftCount ? ` · ${draftCount} autosaved draft${draftCount === 1 ? '' : 's'}` : ''}`

  const effectiveContextOpen = demoConfig?.isContextOpen ?? isContextOpen
  const effectiveMentorOpen = demoConfig?.isMentorOpen ?? isMentorOpen
  const effectiveMentorMounted = Boolean(demoConfig?.isMentorOpen) || isMentorMounted

  return (
    <section className="pb-20">
      {planError && (
        <p role="alert" className="mb-3 text-sm text-rose-600 dark:text-rose-400">
          {planError}. Refresh the journal to retry loading plans.
        </p>
      )}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-[-0.05em]">{view === 'analysis' ? 'Analysis' : view === 'calendar' ? 'Journal calendar' : 'Recent trades'}</h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Journal view" data-tour="journal-views" className="inline-flex h-8 items-center rounded-lg border border-zinc-300 bg-white p-0.5 shadow-sm dark:border-white/[0.14] dark:bg-panel dark:shadow-none">
            {VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={view === item.id}
                onClick={() => navigate(item.path)}
                className={`h-full cursor-pointer rounded-md px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 ${
                  view === item.id
                    ? 'bg-zinc-900 text-white dark:bg-white/10 dark:text-zinc-100'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {view === 'trades' && <TradeViewToggle value={tradeLayout} onChange={setTradeLayout} />}

          <DateRangeFilter
            range={view === 'analysis' ? analyticsRange : range}
            onChange={setRange}
            maxDays={view === 'analysis' ? analyticsDays : null}
            onLockedRangeAttempt={() => openUpgrade('analyticsDays')}
          />

          <button
            type="button"
            onClick={handleOpenContext}
            data-tour="journal-context"
            disabled={isReadOnly}
            title={isReadOnly ? 'Read-only on Free. Upgrade to edit' : "Strategy and default trade properties"}
            className="flex h-8 cursor-pointer items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-700 shadow-sm transition-colors hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 dark:border-white/[0.14] dark:bg-panel dark:text-zinc-200 dark:shadow-none dark:hover:bg-white/[0.06]"
          >
            <SlidersIcon className="h-3.5 w-3.5" />
            Context
            {hasJournalContext(journalContext) && <span aria-label="Context added" className="h-1.5 w-1.5 rounded-full bg-sky-500" />}
          </button>

          <button
            type="button"
            onClick={handlePlanToday}
            onPointerEnter={preloadPlanForm}
            onFocus={preloadPlanForm}
            disabled={isJournalPending || isReadOnly || arePlansLoading || Boolean(planError)}
            title={planError ? 'Could not load plans. Refresh the journal to retry' : isJournalPending ? 'Available once this journal has finished saving' : isReadOnly ? 'Read-only on Free. Upgrade to edit' : "Write today's trading plan"}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-700 shadow-sm transition-colors hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.14] dark:bg-panel dark:text-zinc-200 dark:shadow-none dark:hover:bg-white/[0.06]"
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            Plan today
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewTrade()}
            onPointerEnter={preloadTradeForm}
            onFocus={preloadTradeForm}
            data-tour="add-trade"
            disabled={isReadOnly || isFormOpen}
            title={isReadOnly ? 'Read-only on Free. Upgrade to edit' : isFormOpen ? 'Close the current form before adding another trade' : undefined}
            className="tc-btn-primary h-8 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white transition hover:bg-sky-600"
          >
            + Add trade
          </button>

          <div className="relative">
            <JournalActionsMenu
              onImport={onImportTrades && !isReadOnly ? () => {
                dismissImportHint()
                setIsImportOpen(true)
              } : undefined}
              onExport={() => setIsExportOpen(true)}
              onAutoLog={!isJournalPending ? () => setIsAutoLogOpen(true) : undefined}
              isAutoLogActive={isAutoLogActive}
              onMenuOpen={dismissImportHint}
            />
            {showImportHint && (
              <div
                role="status"
                className="absolute right-0 top-full z-30 mt-2 w-64 rounded-xl border border-sky-200 bg-white p-3 shadow-lg dark:border-sky-400/25 dark:bg-panel-hi"
              >
                <span aria-hidden="true" className="absolute -top-1.5 right-3 h-3 w-3 rotate-45 border-l border-t border-sky-200 bg-white dark:border-sky-400/25 dark:bg-panel-hi" />
                <button
                  type="button"
                  onClick={dismissImportHint}
                  aria-label="Dismiss import tip"
                  className="absolute right-2 top-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100"
                >
                  <span aria-hidden="true">×</span>
                </button>
                <p className="pr-5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">Already have trades?</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Import your trade history from a CSV or Excel file using this menu.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    dismissImportHint()
                    setIsImportOpen(true)
                  }}
                  className="mt-2 cursor-pointer text-xs font-semibold text-sky-800 underline-offset-2 hover:underline dark:text-sky-300"
                >
                  Import trades
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {effectiveContextOpen && !isReadOnly && (
        <Suspense fallback={<DialogSkeleton variant="context" />}>
          <JournalContextDialog
            journalId={journal.id}
            journalName={journal.name}
            context={journalContext}
            mode={journal.mode}
            allowUnchangedSave={Boolean(demoConfig)}
            guideOverlayActive={Boolean(demoConfig)}
            portalTarget={demoConfig?.portalTarget}
            onSave={(context, options) => onSaveContext(journal.id, context, options)}
            onClose={handleCloseContext}
          />
        </Suspense>
      )}

      {isAutoLogOpen && !isJournalPending && (
        <Suspense fallback={null}>
          <AutoLogDialog
            journal={journal}
            onClose={() => setIsAutoLogOpen(false)}
            onAutoLogUpdated={(journalId, config) => journalCtx?.updateJournalAutoLogState?.(journalId, config)}
          />
        </Suspense>
      )}

      {effectiveMentorMounted && (
        <Suspense fallback={<DialogSkeleton variant="mentor" />}>
          <AiMentorDialog
            key={journal.id}
            journalId={journal.id}
            journalName={journal.name}
            currency={currency}
            isOpen={effectiveMentorOpen}
            demoReview={demoConfig?.demoReview ?? null}
            guideOverlayActive={Boolean(demoConfig)}
            portalTarget={demoConfig?.portalTarget}
            onReviewReady={handleMentorReviewReady}
            initialRange={isFiltered ? range : null}
            earliestTradeDate={earliestTradeDate}
            onClose={closeMentor}
            onAddTrade={() => {
              closeMentor()
              handleOpenNewTrade()
            }}
          />
        </Suspense>
      )}

      {isExportOpen && (
        <Suspense fallback={null}>
          <ExportJournalDialog journal={journal} onClose={() => setIsExportOpen(false)} />
        </Suspense>
      )}

      {isImportOpen && (
        <Suspense fallback={null}>
          <ImportTradesDialog
            // journals still being created have no server id yet, so they cannot receive trades
            journals={journals.filter((item) => !item.syncState)}
            currentJournalId={journal.id}
            onImport={onImportTrades}
            onOpenJournal={(id) => {
              setIsImportOpen(false)
              onOpenJournal?.(id)
            }}
            onClose={() => setIsImportOpen(false)}
          />
        </Suspense>
      )}

      {isFormOpen && !isReadOnly && (
        <Suspense fallback={null}>
          <TradeForm
            key={editingTrade?.id ?? 'new-trade'}
            journalId={journal.id}
            journalName={journal.name}
            currency={currency}
            templateFields={templateFields}
            initialTrade={editingTrade}
            initialDate={newTradeDate}
            onSubmit={handleSubmitTrade}
            onCreateTag={handleCreateTag}
            onDeleteTag={handleDeleteTag}
            onClose={handleCloseForm}
            onUploadImage={(file) => onUploadTradeImage(journal.id, file)}
          />
        </Suspense>
      )}

      {planFormState && !isJournalPending && !arePlansLoading && (!planFormState.entryId || currentPlan) && (
        <Suspense fallback={null}>
          <PlanForm
            key={planFormState.formKey ?? currentPlan?.id ?? `new-${planFormState.scope === 'week' ? 'week-' : ''}${planFormState.date}`}
            journalId={journal.id}
            journalName={journal.name}
            draftKey={planDraftKey}
            initialEntry={currentPlan}
            initialDate={planFormState.date}
            scope={currentPlan ? undefined : planFormState.scope}
            initialSections={currentPlan ? undefined : planFormState.sections}
            quickSection={planFormState.scope === 'week' || currentPlan?.scope === 'week' ? planFormState.quickSection : undefined}
            onSubmit={handleSubmitPlan}
            onDelete={currentPlan && !isReadOnly ? () => removeEntry(currentPlan.id) : undefined}
            readOnly={isReadOnly}
            onClose={handleClosePlanForm}
            onUploadImage={uploadImage}
            carryForward={carryForward}
            guideOverlayActive={Boolean(demoConfig)}
          />
        </Suspense>
      )}

      {isReadOnly && (
        <p role="status" className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200">
          Read-only on Free. Upgrade to edit
        </p>
      )}

      {view === 'trades' && guardrailDate && (
        <div role="status" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-900 dark:text-sky-200">
          <span className="font-medium">Filtered to {guardrailDayLabel}</span>
          {guardrailDay && guardrailDay.status !== 'gray' && (
            <span className={guardrailDay.status === 'red' ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}>
              Guardrails {guardrailDay.status === 'red' ? `breached: ${guardrailDay.failures.map((failure) => failure.message).join('; ')}` : 'passed'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setGuardrailDateFilter(null, null)}
            className="ml-auto cursor-pointer font-medium underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40"
          >
            Clear filter
          </button>
        </div>
      )}

      {view === 'calendar' ? (
        <>
          {arePlansLoading && <p role="status" className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">Loading plans…</p>}
          <JournalCalendar
            trades={visibleCompletedTrades}
            plans={plans}
            isReadOnly={isReadOnly}
            isPlansLoading={arePlansLoading || Boolean(planError)}
            selectedDate={isFormOpen ? (editingTrade ? toDateKey(editingTrade.date) : newTradeDate) : planFormState?.date ?? null}
            onPickDate={() => {}}
            onCreateTrade={handleOpenNewTrade}
            onCreatePlan={handleCreatePlan}
            onPlanWeek={handlePlanWeek}
            onOpenTrade={handleOpenEditTrade}
            onOpenPlan={handleOpenPlanEntry}
            headerHint={<CalendarNudge onAddTrade={() => handleOpenNewTrade()} />}
          />
        </>
      ) : journal.trades.length === 0 && !guardrailDate ? (
        <FirstTradeCard
          journalName={journal.name}
          hasStrategy={hasJournalStrategy}
          mentorProgress={mentorProgress}
          onAddTrade={handleOpenNewTrade}
          onPlanToday={handlePlanToday}
          onOpenContext={handleOpenContext}
        />
      ) : view !== 'analysis' && visibleTrades.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-400/60 bg-white/50 p-10 text-center dark:border-white/[0.14] dark:bg-transparent">
          <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">{guardrailDate ? `No trades on ${guardrailDayLabel}.` : `No trades in ${describeRangeInline(range)}.`}</p>
          <button
            type="button"
            onClick={() => (guardrailDate ? setGuardrailDateFilter(null, null) : setRange(ALL_TIME))}
            className="mt-2 cursor-pointer text-xs font-medium text-sky-800 underline-offset-2 transition hover:underline dark:text-sky-300"
          >
            Clear filter
          </button>
        </div>
      ) : view === 'analysis' && analysisTrades.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-400/60 bg-white/50 p-10 text-center dark:border-white/[0.14] dark:bg-transparent">
          <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
            {Number.isInteger(analyticsDays)
              ? `No completed trades in the last ${analyticsDays} days. Free analysis only includes recent trades.`
              : 'Fill in quantity and entry price on a trade draft to include it in analysis.'}
          </p>
        </div>
      ) : view === 'analysis' ? (
        <Suspense fallback={<AnalysisLoading />}>
          <TradeAnalysis
            trades={analysisTrades}
            allTrades={analysisTrades}
            range={analyticsRange}
            currency={currency}
            rangeLabel={isRangeActive(analyticsRange) ? describeRangeInline(analyticsRange) : null}
            mode={journal.mode}
          />
        </Suspense>
      ) : tradeLayout === 'table' ? (
        // borderless table: hairline between rows, details panel floats over the rows below
        <TradeTable
          trades={visibleTrades}
          currency={currency}
          detailFields={cardFields}
          fieldIds={cardFieldIds}
          fieldChoices={fieldChoices}
          onFieldsChange={setCardFieldIds}
          onSelect={isReadOnly ? undefined : handleOpenEditTrade}
          onDelete={isReadOnly ? undefined : (tradeId) => onDeleteTrade(journal.id, tradeId)}
          onRetry={onRetryTrade}
          onDiscard={onDiscardTrade}
        />
      ) : (
        // auto-fill grid of chips: as many >=24rem columns as fit. items-start keeps every chip at its own height,
        // because the hover panel floats over the chips below instead of pushing them down
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,24rem),1fr))] items-start gap-2.5">
          {visibleTrades.map((currentTrade) => (
            <TradeCard
              key={currentTrade.id}
              trade={currentTrade}
              currency={currency}
              detailFields={cardFields}
              fieldIds={cardFieldIds}
              fieldChoices={fieldChoices}
              onFieldsChange={setCardFieldIds}
              onSelect={isReadOnly ? undefined : handleOpenEditTrade}
              onDelete={isReadOnly ? undefined : (tradeId) => onDeleteTrade(journal.id, tradeId)}
              onRetry={onRetryTrade}
              onDiscard={onDiscardTrade}
            />
          ))}
        </div>
      )}

      {mentorProgress?.completed && !mentorProgress.firstFeedbackReceived && !mentorProgress.celebrated && !effectiveMentorOpen && !isFormOpen && !planFormState && (
        <MentorUnlockBadge
          target={mentorProgress.target}
          onDismiss={celebrateMentor}
          onOpenMentor={() => {
            celebrateMentor()
            openMentor()
          }}
        />
      )}

      {!effectiveMentorOpen && !isFormOpen && !planFormState && (
        <MentorOrb
          onOpen={openMentor}
          onWarm={loadAiMentor}
          progress={mentorProgress}
          hasReadyReview={hasReadyMentorReview}
          onLogTrade={() => handleOpenNewTrade()}
          portalTarget={demoConfig?.portalTarget}
        />
      )}
    </section>
  )
}

export default TradeJournal