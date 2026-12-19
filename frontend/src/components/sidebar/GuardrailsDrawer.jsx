import { useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { useLocation, useNavigate } from "react-router"
import { journalContext } from "../../context/Context"
import { buildHeatmap, hasGuardrails, OPEN_GUARDRAILS_EVENT, RULE_LABEL } from "../../utils/guardrails"
import { getGuardrailDateFilter, setGuardrailDateFilter, subscribeGuardrailDate } from "../../utils/guardrailDateFilter"
import { ChevronDownIcon, ShieldIcon } from "../../utils/Icons.jsx"
import { EASE, FADE_BASE, createCancelButton, createSubmitButton, createTextField, fade, focusRing, ghostBtn } from "./sidebarStyles"

const WEEKS = 17

const STATUS_TEXT = { green: "Passed", red: "Breached", gray: "No trades" }
const CELL_COLOR = {
  green: "bg-emerald-500",
  red: "bg-rose-500",
  gray: "bg-zinc-200 dark:bg-white/[0.08]",
}
const DOT_COLOR = { green: "bg-emerald-500", red: "bg-rose-500", gray: "bg-zinc-400 dark:bg-zinc-500" }

const longDate = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })
}

const describeCell = (cell, guardrailsSet) => {
  if (!guardrailsSet) return `${longDate(cell.dateKey)}: guardrails not set`
  if (cell.status === "gray") return `${longDate(cell.dateKey)}: no trades`
  if (cell.status === "green") return `${longDate(cell.dateKey)}: passed, ${cell.tradeCount} trade${cell.tradeCount === 1 ? "" : "s"}`
  return `${longDate(cell.dateKey)}: breached. ${cell.failures.map((failure) => `${RULE_LABEL[failure.rule]}: ${failure.message}`).join(". ")}`
}

/* ---------------------------- tooltip ---------------------------- */

function CellTooltip({ target }) {
  if (!target) return null
  const { cell, rect, guardrailsSet } = target
  const width = 216
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8)
  const above = rect.top > 120
  const style = { left, width, ...(above ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) }
  return createPortal(
    <div
      role="tooltip"
      style={style}
      className="pointer-events-none fixed z-[60] rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[11px] leading-snug shadow-[0_8px_24px_-8px_rgba(0,0,0,0.35)] dark:border-white/[0.14] dark:bg-panel-hi"
    >
      <p className="font-medium text-zinc-900 dark:text-zinc-50">{longDate(cell.dateKey)}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT_COLOR[guardrailsSet ? cell.status : "gray"]}`} />
        {guardrailsSet ? STATUS_TEXT[cell.status] : "Guardrails not set"}
        {cell.tradeCount > 0 && <span className="text-zinc-500 dark:text-zinc-400">· {cell.tradeCount} trade{cell.tradeCount === 1 ? "" : "s"}</span>}
      </p>
      {cell.failures.length > 0 && (
        <ul className="mt-1.5 space-y-1 border-t border-zinc-200 pt-1.5 dark:border-white/[0.10]">
          {cell.failures.map((failure) => (
            <li key={failure.rule} className="text-rose-700 dark:text-rose-300">
              <span className="font-medium">{RULE_LABEL[failure.rule]}:</span> {failure.message}
            </li>
          ))}
        </ul>
      )}
    </div>,
    document.body
  )
}

/* ---------------------------- setup form ---------------------------- */

const toField = (value) => (value === null || value === undefined ? "" : String(value))

function GuardrailsForm({ journal, onSaved, onCancel }) {
  const { updateJournalGuardrails } = useContext(journalContext)
  const current = journal.guardrails
  const id = useId()
  const [stopLossRequired, setStopLossRequired] = useState(current?.stopLossRequired ?? true)
  const [dailyLossEnabled, setDailyLossEnabled] = useState(current?.maxDailyLoss != null)
  const [maxDailyLoss, setMaxDailyLoss] = useState(toField(current?.maxDailyLoss))
  const [tradeLimitEnabled, setTradeLimitEnabled] = useState(current?.maxTradesPerDay != null)
  const [maxTradesPerDay, setMaxTradesPerDay] = useState(toField(current?.maxTradesPerDay))
  const [riskLimitEnabled, setRiskLimitEnabled] = useState(current?.maxRiskPerTrade != null)
  const [maxRiskPerTrade, setMaxRiskPerTrade] = useState(toField(current?.maxRiskPerTrade))
  const [error, setError] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [expandedRule, setExpandedRule] = useState(null)
  const locked = journal.readOnly === true
  const activeCount = Number(stopLossRequired) + Number(dailyLossEnabled) + Number(tradeLimitEnabled) + Number(riskLimitEnabled)
  const stopLossRuleId = `${id}-stop-loss`

  const parseAmount = (raw, label) => {
    const text = raw.trim()
    if (!text) return { value: null }
    const value = Number(text)
    if (!Number.isFinite(value) || value <= 0) return { error: `${label} must be a number above 0` }
    return { value }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isSaving || locked) return
    const daily = dailyLossEnabled ? parseAmount(maxDailyLoss, "Max daily loss") : { value: null }
    const risk = riskLimitEnabled ? parseAmount(maxRiskPerTrade, "Max risk per trade") : { value: null }
    const countText = tradeLimitEnabled ? maxTradesPerDay.trim() : ""
    const count = countText ? Number(countText) : null
    const validationError =
      daily.error || risk.error ||
      (dailyLossEnabled && daily.value === null ? "Enter a max daily loss above 0" : "") ||
      (riskLimitEnabled && risk.value === null ? "Enter a max risk per trade above 0" : "") ||
      (tradeLimitEnabled && count === null ? "Enter a max trades per day limit" : "") ||
      (count !== null && (!Number.isInteger(count) || count < 1 || count > 1000) ? "Max trades per day must be a whole number from 1 to 1000" : "") ||
      (activeCount === 0 ? "Turn on at least one guardrail" : "")
    if (validationError) {
      setError(validationError)
      return
    }
    setError("")
    setIsSaving(true)
    try {
      await updateJournalGuardrails(journal.id, {
        stopLossRequired,
        maxDailyLoss: dailyLossEnabled ? daily.value : null,
        maxTradesPerDay: tradeLimitEnabled ? count : null,
        maxRiskPerTrade: riskLimitEnabled ? risk.value : null
      })
      onSaved()
    } catch (saveError) {
      setError(saveError instanceof TypeError ? "Can't reach the server. Check your connection and retry." : saveError?.message || "Could not save guardrails")
    } finally {
      setIsSaving(false)
    }
  }

  const handleClear = async () => {
    if (isSaving || locked) return
    setIsSaving(true)
    setError("")
    try {
      await updateJournalGuardrails(journal.id, null)
      onSaved()
    } catch (clearError) {
      setError(clearError?.message || "Could not remove guardrails")
    } finally {
      setIsSaving(false)
    }
  }

  const toggle = (enabled, setEnabled, labelId, ruleId) => (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-labelledby={labelId}
      disabled={locked || isSaving}
      onClick={() => {
        const next = !enabled
        setEnabled(next)
        setExpandedRule((currentRule) => next ? ruleId : currentRule === ruleId ? null : currentRule)
      }}
      className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${enabled ? "bg-emerald-600 dark:bg-emerald-500" : "bg-zinc-300 dark:bg-white/[0.16]"}`}
    >
      <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${enabled ? "translate-x-4" : ""}`} />
    </button>
  )

  const disclosure = (ruleId, title) => {
    const expanded = expandedRule === ruleId
    return (
      <button
        type="button"
        aria-label={`${expanded ? "Collapse" : "Expand"} ${title}`}
        aria-expanded={expanded}
        aria-controls={`${ruleId}-content`}
        onClick={() => setExpandedRule((currentRule) => currentRule === ruleId ? null : ruleId)}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-black/[0.05] hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-zinc-100 ${focusRing}`}
      >
        <ChevronDownIcon className={`h-3 w-3 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
      </button>
    )
  }

  const limitCard = ({ fieldId, title, detail, enabled, setEnabled, value, setValue, placeholder, mode, prefix }) => {
    const expanded = expandedRule === fieldId
    return (
      <section
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget)) return
          setExpandedRule((currentRule) => currentRule === fieldId ? null : currentRule)
        }}
        className="rounded-lg border border-zinc-300/80 bg-white/70 px-2.5 py-2 shadow-sm shadow-zinc-900/[0.02] transition-colors dark:border-white/[0.10] dark:bg-white/[0.025] dark:shadow-none"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p id={`${fieldId}-label`} className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200">{title}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {toggle(enabled, setEnabled, `${fieldId}-label`, fieldId)}
            {disclosure(fieldId, title)}
          </div>
        </div>
        <div className={`grid transition-[grid-template-rows,opacity,margin] duration-200 motion-reduce:transition-none ${expanded ? "mt-2 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"}`}>
          <div id={`${fieldId}-content`} className="min-h-0 overflow-hidden" inert={!expanded} aria-hidden={!expanded}>
            <p className="mb-1 text-[9px] leading-snug text-zinc-500 dark:text-zinc-400">{detail}</p>
            <div className="relative">
              {prefix && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[11px] text-zinc-500 dark:text-zinc-400">{prefix}</span>}
              <input
                id={fieldId}
                type="text"
                inputMode={mode}
                autoComplete="off"
                value={value}
                disabled={!enabled || !expanded || locked || isSaving}
                onChange={(event) => setValue(event.target.value)}
                placeholder={placeholder}
                aria-label={title}
                className={`${createTextField} ${prefix ? "pl-11" : ""} disabled:opacity-60`}
              />
            </div>
          </div>
        </div>
      </section>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="px-2.5 pb-2.5 pt-2.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[11px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">Set your limits</h3>
          <p title={journal.name} className="mt-0.5 truncate text-[9px] leading-snug text-zinc-500 dark:text-zinc-400">
            {journal.name} · choose what to track
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-zinc-300/80 bg-white/70 px-1.5 py-0.5 text-[9px] font-medium tabular-nums text-zinc-600 dark:border-white/[0.10] dark:bg-white/[0.04] dark:text-zinc-400">
          {activeCount}/4 active
        </span>
      </div>

      <div className="space-y-2">
        <section
          onBlur={(event) => {
            if (event.currentTarget.contains(event.relatedTarget)) return
            setExpandedRule((currentRule) => currentRule === stopLossRuleId ? null : currentRule)
          }}
          className="rounded-lg border border-zinc-300/80 bg-white/70 px-2.5 py-2 shadow-sm shadow-zinc-900/[0.02] dark:border-white/[0.10] dark:bg-white/[0.025] dark:shadow-none"
        >
          <div className="flex items-center justify-between gap-2">
            <p id={`${stopLossRuleId}-label`} className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200">Require a stop-loss</p>
            <div className="flex shrink-0 items-center gap-1">
              {toggle(stopLossRequired, setStopLossRequired, `${stopLossRuleId}-label`, stopLossRuleId)}
              {disclosure(stopLossRuleId, "stop-loss rule")}
            </div>
          </div>
          <div className={`grid transition-[grid-template-rows,opacity,margin] duration-200 motion-reduce:transition-none ${expandedRule === stopLossRuleId ? "mt-2 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"}`}>
            <div id={`${stopLossRuleId}-content`} className="min-h-0 overflow-hidden" inert={expandedRule !== stopLossRuleId} aria-hidden={expandedRule !== stopLossRuleId}>
              <p className="text-[9px] leading-snug text-zinc-500 dark:text-zinc-400">Checks that each logged trade includes a stop price.</p>
            </div>
          </div>
        </section>
        {limitCard({
          fieldId: `${id}-daily-loss`,
          title: "Max daily loss",
          detail: "Keep the day’s loss below this amount.",
          enabled: dailyLossEnabled,
          setEnabled: setDailyLossEnabled,
          value: maxDailyLoss,
          setValue: setMaxDailyLoss,
          placeholder: "e.g. 500",
          mode: "decimal",
          prefix: journal.currency
        })}
        {limitCard({
          fieldId: `${id}-trade-count`,
          title: "Max trades per day",
          detail: "Stop once you reach your trade limit.",
          enabled: tradeLimitEnabled,
          setEnabled: setTradeLimitEnabled,
          value: maxTradesPerDay,
          setValue: setMaxTradesPerDay,
          placeholder: "e.g. 5",
          mode: "numeric"
        })}
        {limitCard({
          fieldId: `${id}-risk`,
          title: "Max risk per trade",
          detail: "Cap total risk from entry to stop.",
          enabled: riskLimitEnabled,
          setEnabled: setRiskLimitEnabled,
          value: maxRiskPerTrade,
          setValue: setMaxRiskPerTrade,
          placeholder: "e.g. 100",
          mode: "decimal",
          prefix: journal.currency
        })}
      </div>
      {locked && <p className="mt-2 text-[10px] text-zinc-600 dark:text-zinc-400">Read-only on Free. Upgrade to edit.</p>}
      {error && <p role="alert" className="mt-2 rounded-md border border-rose-300/70 bg-rose-50 px-2 py-1.5 text-[10px] leading-snug text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/[0.06] dark:text-rose-300">{error}</p>}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-zinc-300 pt-2 dark:border-white/[0.10]">
        {current ? (
          <button type="button" onClick={handleClear} disabled={locked || isSaving} className={`h-8 rounded-md px-2 text-xs font-medium text-rose-700 hover:bg-rose-500/10 disabled:opacity-40 dark:text-rose-300 ${focusRing} cursor-pointer`}>
            Remove
          </button>
        ) : <span className="text-[10px] text-zinc-500 dark:text-zinc-400">Optional setup</span>}
        <div className="flex items-center gap-2">
          <button type="button" onClick={onCancel} disabled={isSaving} className={createCancelButton}>{current ? "Cancel" : "Later"}</button>
          <button type="submit" disabled={locked || isSaving} className={createSubmitButton}>
            {isSaving && <span aria-hidden="true" className="mr-1.5 inline-block h-3 w-3 animate-spin rounded-full border border-white/50 border-t-white dark:border-zinc-500 dark:border-t-zinc-900" />}
            {isSaving ? "Saving…" : "Save rules"}
          </button>
        </div>
      </div>
    </form>
  )
}

/* ---------------------------- heatmap ---------------------------- */

function GuardrailsHeatmap({ journal, heatmap, onEdit, onPick }) {
  const filter = useSyncExternalStore(subscribeGuardrailDate, getGuardrailDateFilter)
  const selected = filter.journalId === journal.id ? filter.dateKey : null
  const [tip, setTip] = useState(null)

  useEffect(() => {
    if (!tip) return undefined
    const hide = () => setTip(null)
    window.addEventListener("scroll", hide, true)
    window.addEventListener("resize", hide)
    return () => {
      window.removeEventListener("scroll", hide, true)
      window.removeEventListener("resize", hide)
    }
  }, [tip])

  const show = (cell) => (event) => setTip({ cell, rect: event.currentTarget.getBoundingClientRect(), guardrailsSet: true })

  return (
    <div className="px-3 pb-3 pt-3">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[11px] text-zinc-600 dark:text-zinc-400">Last {WEEKS} weeks</span>
        <button type="button" onClick={onEdit} className={`h-6 rounded-md px-1.5 text-[11px] font-medium ${ghostBtn}`}>Edit rules</button>
      </div>

      <div role="group" aria-label="Guardrail heatmap" className="grid grid-flow-col grid-rows-7 justify-start gap-[3px]">
        {heatmap.columns.flat().map((cell) =>
          cell.future ? (
            <span key={cell.dateKey} aria-hidden="true" className="h-[11px] w-[11px]" />
          ) : (
            <button
              key={cell.dateKey}
              type="button"
              aria-label={describeCell(cell, true)}
              aria-pressed={selected === cell.dateKey}
              onMouseEnter={show(cell)}
              onFocus={show(cell)}
              onMouseLeave={() => setTip(null)}
              onBlur={() => setTip(null)}
              onClick={() => onPick(cell.dateKey)}
              className={`h-[11px] w-[11px] cursor-pointer rounded-[3px] transition-transform hover:scale-125 ${CELL_COLOR[cell.status]} ${focusRing} ${selected === cell.dateKey ? "ring-2 ring-sky-500 ring-offset-1 ring-offset-white dark:ring-offset-[#0f0f10]" : ""}`}
            />
          )
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-zinc-600 dark:text-zinc-400">
        {["gray", "green", "red"].map((status) => (
          <span key={status} className="inline-flex items-center gap-1">
            <span aria-hidden="true" className={`h-2 w-2 rounded-[2px] ${CELL_COLOR[status]}`} />
            {STATUS_TEXT[status]} <span className="tabular-nums">{heatmap.counts[status]}</span>
          </span>
        ))}
      </div>
      <CellTooltip target={tip} />
    </div>
  )
}

/* ---------------------------- chip + drawer ---------------------------- */

function GuardrailsDrawer({ journal, isSidebarOpen, setIsSidebarOpen, isMobile = false, onMobileClose, onOpenChange }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [isOpen, setIsOpen] = useState(false)
  // keyed by journal id, so a different journal never inherits an open edit form
  const [editingJournalId, setEditingJournalId] = useState(null)
  const isEditing = editingJournalId === journal?.id
  const setIsEditing = (value) => setEditingJournalId(value ? journal?.id ?? null : null)

  const guardrails = journal?.guardrails ?? null
  const configured = hasGuardrails(guardrails)
  const trades = journal?.trades
  const heatmap = useMemo(
    () => (configured ? buildHeatmap(trades, guardrails, { weeks: WEEKS, currency: journal?.currency }) : null),
    [configured, trades, guardrails, journal?.currency]
  )
  const todayStatus = heatmap?.columns.flat().find((cell) => cell.dateKey === heatmap.todayKey)?.status ?? "gray"

  // the Home page's "Set up Guardrails" prompt asks this drawer to open (after selecting the journal)
  useEffect(() => {
    const openFromHome = () => {
      setIsSidebarOpen(true)
      setIsOpen(true)
    }
    window.addEventListener(OPEN_GUARDRAILS_EVENT, openFromHome)
    return () => window.removeEventListener(OPEN_GUARDRAILS_EVENT, openFromHome)
  }, [setIsSidebarOpen])

  // a day filter belongs to the journal it was picked in
  useEffect(() => {
    setGuardrailDateFilter(null, null)
  }, [journal?.id])

  const showDrawer = isSidebarOpen && isOpen
  useEffect(() => {
    onOpenChange?.(showDrawer)
    return () => onOpenChange?.(false)
  }, [showDrawer, onOpenChange])

  if (!journal) return null

  const toggle = () => {
    if (!isSidebarOpen) {
      setIsSidebarOpen(true)
      setIsOpen(true)
      return
    }
    setIsOpen((value) => !value)
  }

  const handlePick = (dateKey) => {
    const active = getGuardrailDateFilter()
    // clicking the selected day again clears the filter
    if (active.journalId === journal.id && active.dateKey === dateKey) {
      setGuardrailDateFilter(null, null)
      return
    }
    setGuardrailDateFilter(journal.id, dateKey)
    if (pathname !== "/") navigate("/")
    if (isMobile) onMobileClose?.()
  }

  const showForm = !configured || isEditing
  const handleCancelSetup = () => {
    if (configured) setIsEditing(false)
    else setIsOpen(false)
  }

  return (
    <div className="shrink-0" data-tour="sidebar-guardrails">
      {/* Drawer: grows upward by taking height from the journals list above it, so it never covers the cards */}
      <div
        className={`grid transition-[grid-template-rows,opacity,visibility] duration-300 ${EASE} motion-reduce:transition-none ${
          showDrawer ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0"
        }`}
      >
        <div id="guardrails-drawer" className="min-h-0 overflow-hidden">
          <div style={{ maxHeight: "min(45vh, calc(100dvh - 25rem))" }} className="subtle-scrollbar max-h-[45vh] w-[260px] overflow-y-auto border-t border-zinc-300 bg-white/60 dark:border-white/[0.10] dark:bg-white/[0.015]">
            {showForm ? (
              <GuardrailsForm key={`${journal.id}-${guardrails?.updatedAt ?? "unset"}`} journal={journal} onSaved={() => setIsEditing(false)} onCancel={handleCancelSetup} />
            ) : (
              <GuardrailsHeatmap journal={journal} heatmap={heatmap} onEdit={() => setIsEditing(true)} onPick={handlePick} />
            )}
          </div>
        </div>
      </div>

      {/* Chip row: sits right above the footer's separating line */}
      <div className="relative h-10">
        <div className={`absolute inset-y-0 left-0 flex w-[260px] items-center px-2 ${FADE_BASE} ${fade(isSidebarOpen)}`}>
          <button
            type="button"
            onClick={toggle}
            aria-expanded={showDrawer}
            aria-controls="guardrails-drawer"
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] ${ghostBtn}`}
          >
            <ShieldIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">Guardrails</span>
            <span className="ml-auto flex items-center gap-2">
              {configured ? (
                <span title={`Today: ${STATUS_TEXT[todayStatus]}`} className={`h-2 w-2 rounded-full ${DOT_COLOR[todayStatus]}`}>
                  <span className="sr-only">Today: {STATUS_TEXT[todayStatus]}</span>
                </span>
              ) : (
                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:text-sky-300">Set up</span>
              )}
              <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform duration-300 ${showDrawer ? "" : "rotate-180"}`} />
            </span>
          </button>
        </div>
        <div className={`absolute inset-y-0 left-0 flex w-[56px] items-center justify-center ${FADE_BASE} ${fade(!isSidebarOpen)}`}>
          <button
            type="button"
            onClick={toggle}
            title="Guardrails"
            aria-label="Guardrails"
            className={`relative flex h-8 w-8 items-center justify-center rounded-md ${ghostBtn}`}
          >
            <ShieldIcon className="h-4 w-4" />
            {configured && <span aria-hidden="true" className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${DOT_COLOR[todayStatus]}`} />}
          </button>
        </div>
      </div>
    </div>
  )
}

export default GuardrailsDrawer
