import { useCallback, useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import FormDrawer from '../../common/FormDrawer'
import PropertyRow from '../../common/PropertyRow'
import DeferredEditor from '../../common/DeferredEditor'
import WeeklyPlanFields from './WeeklyPlanFields'
import { ghostFooterButton } from '../../common/formStyles'
import { CalendarIcon } from '../../../utils/Icons.jsx'
import { todayKey } from '../../../utils/calendar'
import { useDebouncedAutosave } from '../../../hooks/useDebouncedAutosave'
import { useDeepFocus } from '../../../context/useDeepFocus'
import { clearFormDraft, readFormDraft, writeFormDraft } from '../../../utils/formDraftStorage'
import ShortcutHint from '../../common/ShortcutHint'
import { createClientMutationId } from '../../../utils/clientMutationId'
import {
  DEFAULT_WEEKLY_SECTIONS, EMPTY_WEEKLY, MAX_TITLE, appendWeeklyPlanHtml, hasWeeklyContent, htmlHasText,
  sanitizeWeekly, sanitizeWeeklySections, weekRangeLabel, weekStartKey, weekTitle, weeklyDraftKey
} from '../../../utils/quickPlan'

const isMode = (value) => value === 'quick' || value === 'full'

const modeButton = (active) => `inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium transition-colors duration-150 focus:outline-none focus-visible:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:bg-white/[0.08] ${active ? 'bg-zinc-100 text-cyan-800 dark:bg-white/[0.08] dark:text-cyan-300' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'}`

/**
 * The weekly variant of PlanForm, rendered in the same drawer. A weekly plan is saved with scope "week" and `date` set
 * to the week's first day (Monday, as a "YYYY-MM-DD" string). The week is shown as text, never picked.
 *
 * A NEW weekly plan opens in Quick mode; an existing one opens in the full editor, as a daily plan does.
 * Its draft is stored under its own key, so it never mixes with a daily draft.
 *
 * Props are PlanForm's, plus `journalId` (used for the draft key).
 * `initialDate` is the week's FIRST day (the calendar passes it, following its own first weekday); it is used as given.
 * Without one, a new plan is for the week of today, starting on Monday.
 * `initialSections` are the section cards to open on a NEW plan, on top of the default ones (a restored draft wins).
 */
function WeeklyPlanForm({ journalName, journalId, initialEntry = null, initialDate, initialSections: requestedSections, quickSection, onSubmit, onDelete, onClose, onUploadImage, guideOverlayActive = false, readOnly = false }) {
  const [isNewPlan] = useState(() => !initialEntry)
  const [weekStart] = useState(() => initialEntry?.date ?? initialDate ?? weekStartKey(todayKey()))
  const draftKey = weeklyDraftKey(journalId ?? initialEntry?.journalId ?? 'journal', weekStart)
  const [savedDraft] = useState(() => readFormDraft(draftKey))
  const savedValues = savedDraft?.values && typeof savedDraft.values === 'object' ? savedDraft.values : {}
  const initialTitle = typeof savedValues.title === 'string' ? savedValues.title : initialEntry?.title ?? ''
  const initialContent = typeof savedDraft?.content === 'string' ? savedDraft.content : initialEntry?.content ?? ''
  const [initialMode] = useState(() => (quickSection ? 'quick' : initialEntry ? 'full' : savedDraft && isMode(savedDraft.mode) ? savedDraft.mode : 'quick'))
  const { register, subscribe, getValues, watch } = useForm({ defaultValues: { title: initialTitle } })
  const drawerRef = useRef(null)
  const editorRef = useRef(null)
  const editorDraftRef = useRef(initialContent)
  const latestTitleRef = useRef(initialTitle)
  const draftClosedRef = useRef(false)
  const hasEditsRef = useRef(false)
  const clientMutationIdRef = useRef(savedDraft?.clientMutationId ?? initialEntry?.clientMutationId ?? createClientMutationId())
  const [initialQuick] = useState(() => sanitizeWeekly(savedDraft?.quick))
  const [initialSections] = useState(() => {
    if (quickSection) {
      if (quickSection === 'bias') return []
      const savedSections = savedDraft ? sanitizeWeeklySections(savedDraft.sections) : []
      return [...new Set([...savedSections, quickSection])]
    }
    if (savedDraft) return sanitizeWeeklySections(savedDraft.sections)
    const extra = Array.isArray(requestedSections) ? sanitizeWeeklySections(requestedSections) : []
    return [...DEFAULT_WEEKLY_SECTIONS, ...extra.filter((key) => !DEFAULT_WEEKLY_SECTIONS.includes(key))]
  })
  const modeRef = useRef(initialMode)
  const quickRef = useRef(initialQuick)
  const sectionsRef = useRef(initialSections)
  const contentTouchedRef = useRef(Boolean(savedDraft))
  const [mode, setMode] = useState(initialMode)
  const [quick, setQuick] = useState(initialQuick)
  const [sections, setSections] = useState(initialSections)
  const [seedHtml, setSeedHtml] = useState(initialContent)
  const [fullHasText, setFullHasText] = useState(() => htmlHasText(initialContent))
  const [isSaving, setIsSaving] = useState(false)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)
  const [showRestored, setShowRestored] = useState(Boolean(savedDraft))
  const [submitError, setSubmitError] = useState('')
  const { isEnabled: deepMode, preferences, setPlanHeaderHost } = useDeepFocus()
  const isQuick = mode === 'quick'

  const persistDraft = useCallback((title = latestTitleRef.current) => {
    if (draftClosedRef.current) return
    writeFormDraft(draftKey, {
      values: { title: typeof title === 'string' ? title : '' },
      content: editorDraftRef.current,
      mode: modeRef.current,
      quick: quickRef.current,
      sections: sectionsRef.current,
      clientMutationId: clientMutationIdRef.current
    })
  }, [draftKey])

  useEffect(() => {
    let saveTimer
    const unsubscribe = subscribe({
      formState: { values: true },
      callback: ({ values }) => {
        hasEditsRef.current = true
        latestTitleRef.current = values.title
        clearTimeout(saveTimer)
        saveTimer = setTimeout(() => persistDraft(values.title), 200)
      }
    })
    const flushDraft = () => persistDraft()
    window.addEventListener('pagehide', flushDraft)
    return () => {
      clearTimeout(saveTimer)
      unsubscribe()
      window.removeEventListener('pagehide', flushDraft)
    }
  }, [persistDraft, subscribe])

  const handleQuickChange = (next) => {
    hasEditsRef.current = true
    quickRef.current = next
    setQuick(next)
    persistDraft()
    if (latestTitleRef.current?.trim() && !readOnly) scheduleAutosave()
  }

  const handleSectionsChange = (next) => {
    hasEditsRef.current = true
    sectionsRef.current = next
    setSections(next)
    persistDraft()
    if (latestTitleRef.current?.trim() && !readOnly) scheduleAutosave()
  }

  const openFullEditor = () => {
    if (modeRef.current === 'full') return
    hasEditsRef.current = true
    const seed = appendWeeklyPlanHtml(editorDraftRef.current, quickRef.current, sectionsRef.current)
    editorDraftRef.current = seed
    if (hasWeeklyContent(quickRef.current, sectionsRef.current)) contentTouchedRef.current = true
    quickRef.current = EMPTY_WEEKLY
    sectionsRef.current = [...DEFAULT_WEEKLY_SECTIONS]
    modeRef.current = 'full'
    setQuick(EMPTY_WEEKLY)
    setSections([...DEFAULT_WEEKLY_SECTIONS])
    setSeedHtml(seed)
    setFullHasText(htmlHasText(seed))
    setMode('full')
    persistDraft()
    if (latestTitleRef.current?.trim() && !readOnly) scheduleAutosave()
  }

  // only while the editor is empty: free-form text can't be shown as fields
  const openQuickPlan = () => {
    if (modeRef.current === 'quick') return
    if (htmlHasText(editorDraftRef.current)) return
    hasEditsRef.current = true
    editorDraftRef.current = ''
    modeRef.current = 'quick'
    setSeedHtml('')
    setMode('quick')
    persistDraft()
    if (latestTitleRef.current?.trim() && !readOnly) scheduleAutosave()
  }

  const handleClose = () => {
    if (hasEditsRef.current) {
      persistDraft(getValues().title)
      void flushAutosave()
    }
    draftClosedRef.current = true
    onClose()
  }

  const isBusy = isSaving

  const lastSavedSignatureRef = useRef(initialEntry
    ? JSON.stringify([initialEntry.title, initialEntry.date, initialEntry.content ?? ''])
    : '')
  const savePlanSnapshot = useCallback(async (force = false) => {
    if (readOnly) return
    const title = typeof getValues().title === 'string' ? getValues().title.trim() : ''
    if (!title) return
    let payload
    let prepare
    if (isQuick) {
      payload = {
        title,
        date: weekStart,
        scope: 'week',
        content: appendWeeklyPlanHtml(editorDraftRef.current, quickRef.current, sectionsRef.current),
        images: initialEntry?.images ?? [],
        removedImages: [],
        clientMutationId: clientMutationIdRef.current
      }
    } else {
      const draft = await editorRef.current.getDraft()
      payload = {
        title,
        date: weekStart,
        scope: 'week',
        content: draft.html,
        images: draft.images,
        removedImages: draft.removedImages,
        clientMutationId: clientMutationIdRef.current
      }
      prepare = draft.prepare
    }
    const signature = JSON.stringify([payload.title, payload.date, payload.content])
    if (!force && signature === lastSavedSignatureRef.current) return
    if (force) setIsSaving(true)
    setSubmitError('')
    editorRef.current?.markSubmitted()
    try {
      const saved = await onSubmit(payload, prepare)
      if (!saved?.id) throw new Error('Could not confirm the weekly plan save. Your changes are still available to retry.')
      lastSavedSignatureRef.current = signature
      setSubmitError('')
      const currentTitle = getValues().title?.trim() ?? ''
      const currentContent = isQuick
        ? appendWeeklyPlanHtml(editorDraftRef.current, quickRef.current, sectionsRef.current)
        : editorDraftRef.current
      if (JSON.stringify([currentTitle, weekStart, currentContent]) === signature) {
        clearFormDraft(draftKey)
        if (isNewPlan) clearFormDraft(`tradecommit:plan-form-draft:${journalId}:${saved.id}`)
      }
      return saved
    } catch (error) {
      setSubmitError(error?.message || 'Could not save the plan. Please try again.')
      throw error
    } finally {
      if (force) setIsSaving(false)
    }
  }, [draftKey, getValues, initialEntry?.images, isNewPlan, isQuick, journalId, onSubmit, readOnly, weekStart])
  const { schedule: scheduleAutosave, flush: flushAutosave, status: autosaveStatus, error: autosaveError } = useDebouncedAutosave(savePlanSnapshot)

  useEffect(() => {
    const unsubscribe = subscribe({
      formState: { values: true },
      callback: ({ values }) => {
        latestTitleRef.current = values.title
        if (values.title?.trim() && !readOnly) scheduleAutosave()
      }
    })
    return unsubscribe
  }, [readOnly, scheduleAutosave, subscribe])

  const handleDelete = async () => {
    setSubmitError('')
    setIsSaving(true)
    try {
      await flushAutosave()
      await onDelete()
      clearFormDraft(draftKey)
      drawerRef.current?.close()
    } catch (error) {
      setSubmitError(error.message || 'Could not delete this weekly plan. Please try again.')
      setIsSaving(false)
    }
  }

  const breadcrumb = (
    <>
      {journalName}
      <span className="mx-1.5 opacity-60">/</span>
      {initialEntry ? 'Weekly plan' : 'New weekly plan'}
    </>
  )

  const title = watch('title')
  const autosaveLabel = readOnly
    ? 'Read-only'
    : !title?.trim()
      ? 'Add a title to autosave'
      : autosaveStatus === 'saving' || autosaveStatus === 'scheduled'
        ? 'Saving…'
        : autosaveStatus === 'saved'
          ? 'Saved'
          : autosaveStatus === 'error'
            ? autosaveError
            : 'Autosaves as you type'

  const footer = (
    <>
      <div className="flex items-center gap-2">
        {onDelete && !isConfirmingDelete && (
          <button type="button" onClick={() => setIsConfirmingDelete(true)} disabled={isBusy || autosaveStatus === 'saving' || autosaveStatus === 'scheduled'} className="h-9 rounded-lg px-3 text-[13px] font-medium text-rose-700 transition-colors hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-300">
            Delete
          </button>
        )}
        {onDelete && isConfirmingDelete && (
          <>
            <span role={isSaving ? 'status' : undefined} aria-live="polite" className="text-[13px] text-zinc-600 dark:text-zinc-300">
              {isSaving ? 'Deleting plan...' : 'Delete this plan?'}
            </span>
            <button type="button" onClick={() => setIsConfirmingDelete(false)} disabled={isSaving} className={ghostFooterButton}>Keep</button>
            <button type="button" onClick={handleDelete} disabled={isSaving} className="inline-flex h-9 min-w-[100px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-rose-600 px-3 text-[13px] font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-default disabled:opacity-70 dark:bg-rose-500 dark:hover:bg-rose-600">
              {isSaving && <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/50 border-t-white" />}
              {isSaving ? 'Deleting...' : 'Delete'}
            </button>
          </>
        )}
        {autosaveStatus === 'error'
          ? <p role="alert" className="max-w-[360px] text-xs font-medium text-rose-700 dark:text-rose-300">{autosaveError}</p>
          : submitError && <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">{submitError}</p>}
      </div>

      <div className="flex items-center gap-2">
        <p role="status" aria-live="polite" className={`text-xs ${autosaveStatus === 'error' ? 'text-rose-700 dark:text-rose-300' : 'text-zinc-500 dark:text-zinc-400'}`}>
          {autosaveStatus === 'error' ? 'Autosave failed' : autosaveLabel}
        </p>
        {guideOverlayActive && (
          <button
            type="button"
            data-tour="plan-save"
            disabled={isBusy || !title?.trim()}
            onClick={() => { void savePlanSnapshot(true) }}
            className="inline-flex h-8 items-center justify-center rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Save plan'}
          </button>
        )}
        <ShortcutHint className="shrink-0" />
      </div>
    </>
  )

  return (
    <FormDrawer
      ref={drawerRef}
      ariaTitle={`${initialEntry ? 'Edit weekly plan in' : 'New weekly plan in'} ${journalName}`}
      breadcrumb={breadcrumb}
      deepMode={deepMode}
      deepTheme={preferences.focusTheme}
      headerExtra={<div ref={setPlanHeaderHost} className="flex items-center gap-1" />}
      onSubmit={(event) => event.preventDefault()}
      onClose={handleClose}
      footer={footer}
      canClose={!isBusy}
      canSubmit={false}
      guideOverlayActive={guideOverlayActive}
    >
      <input
        {...register('title')}
        aria-label="Plan title"
        autoComplete="off"
        maxLength={MAX_TITLE}
        placeholder={initialEntry ? weekTitle(weekStart) : 'Weekly plan title (required to autosave)'}
        className="w-full bg-transparent text-3xl font-bold tracking-tight text-zinc-900 outline-none placeholder:font-bold placeholder:text-zinc-300 sm:text-4xl sm:leading-tight dark:text-zinc-50 dark:placeholder:text-zinc-700"
      />

      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="inline-flex items-center rounded-md bg-zinc-100 px-2 py-1 font-medium text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300">
          Journal plan
        </span>
        <span className="rounded-md bg-zinc-100 px-2 py-1 font-medium text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300">Weekly</span>
        {isNewPlan && (
          <div role="group" aria-label="Writing mode" className="ml-auto inline-flex items-center rounded-lg border border-zinc-200 p-0.5 dark:border-white/[0.10]">
            <button type="button" aria-pressed={isQuick} onClick={openQuickPlan} disabled={!isQuick && fullHasText} title={!isQuick && fullHasText ? 'Clear the editor to switch back to Quick plan' : undefined} className={modeButton(isQuick)}>Quick plan</button>
            <button type="button" aria-pressed={!isQuick} onClick={openFullEditor} className={modeButton(!isQuick)}>Full editor</button>
          </div>
        )}
      </div>
      {showRestored && (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-x-2 text-xs text-zinc-500 dark:text-zinc-400">
          Restored your unsaved draft.
          <button type="button" onClick={() => setShowRestored(false)} className="font-medium text-zinc-600 hover:text-zinc-900 hover:underline focus:outline-none focus-visible:underline dark:text-zinc-300 dark:hover:text-zinc-100">Dismiss</button>
        </p>
      )}

      <div className="mt-6">
        <PropertyRow Icon={CalendarIcon} label="Week">
          <p className="flex h-8 items-center px-2 text-sm font-medium text-zinc-900 dark:text-zinc-50">{weekRangeLabel(weekStart) || weekStart}</p>
        </PropertyRow>
      </div>

      <hr className="my-6 border-zinc-300 dark:border-white/[0.12]" />

      {isQuick ? (
        <WeeklyPlanFields
          values={quick}
          sections={sections}
          onChange={handleQuickChange}
          onSectionsChange={handleSectionsChange}
          autoFocus={!savedDraft}
          onOpenFullEditor={openFullEditor}
        />
      ) : (
        <DeferredEditor
          ref={editorRef}
          id="plan-content"
          label="Weekly plan"
          initialHtml={seedHtml}
          placeholder="Key levels, events to watch, risk budget, goals, rules…"
          onUploadImage={onUploadImage}
          onChange={(html) => {
            if (draftClosedRef.current) return
            hasEditsRef.current = true
            editorDraftRef.current = html
            contentTouchedRef.current = true
            setFullHasText(htmlHasText(html))
            persistDraft()
            if (latestTitleRef.current?.trim() && !readOnly) scheduleAutosave()
          }}
        />
      )}
    </FormDrawer>
  )
}

export default WeeklyPlanForm
