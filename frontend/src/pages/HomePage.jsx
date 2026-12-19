import { useContext, useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router'
import { journalContext } from '../context/Context'
import { useDeepFocus } from '../context/useDeepFocus'
import ScrollFade from '../components/common/ScrollFade.jsx'
import HomeHeader from '../components/home/HomeHeader'
import HomeEmpty from '../components/home/HomeEmpty'
import TodayRow from '../components/home/TodayRow'
import EquityPanel from '../components/home/EquityPanel'
import ConsistencyCard from '../components/home/ConsistencyCard'
import GoalsPanel from '../components/home/GoalsPanel'
import BottomStrip from '../components/home/BottomStrip'
import { useGoals } from '../hooks/useGoals'
import { useHidePnl } from '../hooks/useHidePnl'
import { useHomePlans } from '../hooks/useHomePlans'
import { useHomePrefs } from '../hooks/useHomePrefs'
import { useMentorProgress } from '../hooks/useMentorProgress'
import { useProfile } from '../hooks/useProfile'
import { clearFormDraft, writeFormDraft } from '../utils/formDraftStorage'
import { OPEN_GUARDRAILS_EVENT } from '../utils/guardrails'
import { openUpgrade } from '../utils/upgrade'
import {
  availableModes,
  bestMonth,
  bestSetup,
  buildInsights,
  buildScopeOptions,
  buildScopeSeries,
  clampRangeToLimit,
  collectJournaledDays,
  computeAttention,
  computeStreak,
  firstNameOf,
  greetingFor,
  rangeExceedsLimit,
  resolveHomeRange,
  resolveScope,
  savedTrades,
  todayKey,
  validScope
} from '../utils/homeStats'

const dateLabel = (now) => now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

function HomePage() {
  const navigate = useNavigate()
  const { openCreateForm, openMobileNav } = useOutletContext() ?? {}
  const { journals, isLoading, selectJournal, updateJournalStartingBalance } = useContext(journalContext)
  const { profile, entitlements } = useProfile()
  const [hidden] = useHidePnl()
  const { isEnabled: deepModeOn, setIsEnabled: setDeepMode, setMainHeaderHost } = useDeepFocus()
  const [prefs, updatePrefs] = useHomePrefs()
  const goalsState = useGoals()
  const { plansByJournal, isLoading: plansLoading } = useHomePlans(journals)
  const [focusId, setFocusId] = useState(null)
  const [goalPrefill, setGoalPrefill] = useState(null)

  const today = todayKey()

  useEffect(() => () => setMainHeaderHost(null), [setMainHeaderHost])


  /* ----------------------------- scope, mode, range ---------------------------- */
  const scopeOptions = useMemo(() => buildScopeOptions(journals), [journals])
  const scopeId = validScope(prefs.scope, journals)
  const scopeJournals = useMemo(() => resolveScope(scopeId, journals), [scopeId, journals])
  const modes = availableModes(scopeJournals)
  const mode = modes[prefs.mode].enabled ? prefs.mode : 'r'

  const analyticsDays = entitlements?.analyticsDays ?? null
  const requested = resolveHomeRange(prefs.range, today)
  // a plan with a shorter analytics window never draws further back than it allows
  const rangeId = rangeExceedsLimit(requested, analyticsDays, today) ? '1m' : prefs.range
  const range = clampRangeToLimit(resolveHomeRange(rangeId, today), analyticsDays, today)

  const { series, unavailable } = useMemo(
    () => buildScopeSeries(scopeJournals, { range, mode, today }),
    [scopeJournals, range.from, range.to, mode, today] // eslint-disable-line react-hooks/exhaustive-deps -- range is derived from these
  )
  const focus = series.find((item) => item.id === focusId) ?? series[0] ?? null
  const focusJournal = journals.find((journal) => journal.id === focus?.id) ?? scopeJournals[0] ?? null

  /* ------------------------------- derived figures ------------------------------ */
  const streak = useMemo(
    () => computeStreak(collectJournaledDays(journals, plansByJournal), { weekdaysOnly: prefs.weekdaysOnly, today }),
    [journals, plansByJournal, prefs.weekdaysOnly, today]
  )
  const attention = useMemo(() => computeAttention(journals), [journals])
  const insight = useMemo(() => buildInsights(focusJournal, { today })[0] ?? null, [focusJournal, today])
  const bests = useMemo(
    () => ({ setup: focusJournal ? bestSetup(focusJournal) : null, month: focusJournal ? bestMonth(focusJournal, mode) : null }),
    [focusJournal, mode]
  )
  const savedCount = journals.reduce((total, journal) => total + savedTrades(journal).length, 0)
  const { progress: mentor } = useMentorProgress(savedCount)

  const liveJournals = journals.filter((journal) => journal.mode !== 'backtest')
  const planStatus = liveJournals.length === 0
    ? null
    : liveJournals.some((journal) => (plansByJournal[journal.id] ?? []).some((plan) => plan.date === today && (!plan.scope || plan.scope === 'day')))

  const writable = journals.filter((journal) => !journal.readOnly)
  const addTarget = (focusJournal && !focusJournal.readOnly ? focusJournal : null) ?? writable.find((journal) => journal.mode !== 'backtest') ?? writable[0] ?? null

  /* --------------------------------- actions ----------------------------------- */
  const goToJournal = (journalId, path = '/') => {
    selectJournal(journalId)
    navigate(path)
  }
  const addTrade = () => {
    if (!addTarget) return
    // the journal page opens the trade form from this saved flag, exactly as after a reload with the form open
    clearFormDraft(`tradecommit:open-trade-form:${addTarget.id}`)
    writeFormDraft(`tradecommit:open-trade-form:${addTarget.id}`, { open: true, tradeId: null, date: null })
    goToJournal(addTarget.id)
  }
  const setupGuardrails = () => {
    if (!focusJournal) return
    selectJournal(focusJournal.id)
    openMobileNav?.()
    // after the selected journal has re-rendered the drawer
    window.setTimeout(() => window.dispatchEvent(new Event(OPEN_GUARDRAILS_EVENT)), 0)
  }
  const makeGoal = (goal) => {
    const active = goalsState.goals.filter((item) => item.status === 'active').length
    const limit = entitlements?.maxActiveGoals ?? null
    if (limit !== null && active >= limit) return openUpgrade('maxActiveGoals')
    setGoalPrefill({ ...goal })
  }

  /* ---------------------------------- render ----------------------------------- */
  if (isLoading) {
    return (
      <>
        <div ref={setMainHeaderHost} className="absolute left-1/2 top-3 z-[80] flex -translate-x-1/2 items-center gap-1" />
        <div aria-busy="true" className="flex-1 p-3 sm:p-6 md:p-8">
          <span role="status" className="sr-only">Loading your home page…</span>
          <div className="mx-auto max-w-6xl animate-pulse space-y-4">
            <div className="h-12 w-2/3 rounded-xl bg-zinc-200/70 dark:bg-white/[0.06]" />
            <div className="h-96 rounded-2xl bg-zinc-200/70 dark:bg-white/[0.06]" />
          </div>
        </div>
      </>
    )
  }

  const isNewUser = journals.length === 0 || savedCount === 0

  return (
    <>
      <div ref={setMainHeaderHost} className="absolute left-1/2 top-3 z-[80] flex -translate-x-1/2 items-center gap-1" />
      <ScrollFade className="flex min-h-0 flex-1 flex-col" scrollClassName="subtle-scrollbar flex-1 overflow-y-auto p-3 sm:p-6 md:p-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
          <HomeHeader
            greeting={greetingFor(new Date().getHours())}
            name={firstNameOf(profile)}
            dateLabel={dateLabel(new Date())}
            streak={streak}
            weekdaysOnly={prefs.weekdaysOnly}
            onAddTrade={addTrade}
            addDisabled={!addTarget}
            addTitle={!addTarget && journals.length > 0 ? 'Every journal is read-only on your plan' : journals.length === 0 ? 'Create a journal first' : undefined}
            openMobileNav={openMobileNav}
          />

          {isNewUser ? (
            <HomeEmpty
              hasJournal={journals.length > 0}
              readOnly={!addTarget}
              onCreateJournal={() => openCreateForm?.('journals')}
              onAddTrade={addTrade}
            />
          ) : (
            <>
              <TodayRow
                planStatus={planStatus}
                onOpenPlan={() => liveJournals[0] && goToJournal((focusJournal?.mode !== 'backtest' ? focusJournal : liveJournals[0]).id)}
                attention={attention}
                mentor={mentor}
                deepModeOn={deepModeOn}
                onToggleDeepMode={() => setDeepMode((value) => !value)}
              />

              <EquityPanel
                scopeOptions={scopeOptions}
                scopeId={scopeId}
                onScopeChange={(id) => { updatePrefs({ scope: id }); setFocusId(null) }}
                modes={modes}
                mode={mode}
                onModeChange={(id) => updatePrefs({ mode: id })}
                rangeId={rangeId}
                onRangeChange={(id) => updatePrefs({ range: id })}
                analyticsDays={analyticsDays}
                today={today}
                series={series}
                unavailable={unavailable}
                journalsInScope={scopeJournals}
                focus={focus}
                onFocus={setFocusId}
                hidden={hidden}
                entitlements={entitlements}
                onSaveBalance={updateJournalStartingBalance}
              />

              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <ConsistencyCard
                  journal={focusJournal}
                  weekdaysOnly={prefs.weekdaysOnly}
                  onWeekdaysOnlyChange={(value) => updatePrefs({ weekdaysOnly: value })}
                  onSetupGuardrails={setupGuardrails}
                />
                <GoalsPanel
                  goalsState={goalsState}
                  journals={journals}
                  plansByJournal={plansByJournal}
                  today={today}
                  hidden={hidden}
                  entitlements={entitlements}
                  prefill={goalPrefill}
                  ready={!plansLoading}
                />
              </div>

              <BottomStrip
                streak={streak}
                weekdaysOnly={prefs.weekdaysOnly}
                bestSetup={bests.setup}
                bestMonth={bests.month}
                mode={mode}
                currency={focus?.currency}
                hidden={hidden}
                insight={insight}
                onMakeGoal={makeGoal}
                onSeeBreakdown={() => focusJournal && goToJournal(focusJournal.id, '/analysis')}
              />
            </>
          )}
        </div>
      </ScrollFade>
    </>
  )
}

export default HomePage
