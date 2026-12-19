import { useState } from 'react'
import EquityCurve from '../rightContainer/journal/EquityCurve'
import { seriesColor } from '../rightContainer/journal/seriesColors'
import { canViewMetric } from '../../config/analyticsAccess'
import { requestUpgrade } from '../../utils/upgradePrompt'
import { formatDateKey, formatPercent, formatRatio, formatR } from '../../utils/tradeAnalytics'
import { HOME_RANGES, rangeExceedsLimit, rangePhrase, resolveHomeRange } from '../../utils/homeStats'
import { LockIcon } from '../../utils/Icons.jsx'
import { friendlyName, MODE_LABEL, makeValueFormatter } from './homeFormat'
import Select from './Select'
import { card, inputClass, mutedText, segment, segmentWrap, subtleBtn } from './ui'

const toneOf = (value) => (value > 0 ? 'text-emerald-600 dark:text-emerald-400' : value < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-zinc-900 dark:text-zinc-100')

function StatCell({ label, value, tone = '', locked, onUnlock }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-zinc-600 dark:text-zinc-400">{label}</p>
      {locked ? (
        <button type="button" onClick={onUnlock} title="Available on Pro" aria-label={`${label}: available on Pro`} className="mt-1.5 inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300">
          <LockIcon className="h-3.5 w-3.5" /> Pro
        </button>
      ) : (
        <p className={`mt-1 truncate text-xl font-semibold tracking-tight tabular-nums ${tone || 'text-zinc-900 dark:text-zinc-100'}`}>{value}</p>
      )}
    </div>
  )
}

/** Inline editor for the optional starting balance that "%" needs. */
function BalanceEditor({ journal, onSave }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter an amount greater than 0')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(journal.id, amount)
    } catch (saveError) {
      setError(saveError?.message || 'Could not save the starting balance')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <label className="text-xs text-zinc-700 dark:text-zinc-300" htmlFor={`balance-${journal.id}`}>
        {friendlyName(journal.name)}
      </label>
      <input
        id={`balance-${journal.id}`}
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={`Starting balance (${journal.currency})`}
        className={`${inputClass} !h-8 !w-52 !text-xs`}
      />
      <button type="submit" disabled={busy || value === ''} className={subtleBtn}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      {error && <span role="alert" className="text-xs text-rose-500">{error}</span>}
    </form>
  )
}

function EquityPanel({
  scopeOptions, scopeId, onScopeChange,
  modes, mode, onModeChange,
  rangeId, onRangeChange, analyticsDays, today,
  series, unavailable, journalsInScope, focus, onFocus,
  hidden, entitlements, onSaveBalance
}) {
  const currency = focus?.currency ?? journalsInScope[0]?.currency
  const formatValue = makeValueFormatter({ mode, currency, hidden })
  const range = resolveHomeRange(rangeId, today)
  const multi = series.length > 1
  const single = scopeOptions.length <= 1
  const visibleSeries = series.filter((item) => item.points.length > 0)
  const canSee = (id) => canViewMetric(id, entitlements)
  const unlock = (id) => () => requestUpgrade(id)

  const delta = focus ? focus.weekDelta : 0
  const noteSkipped = mode === 'r' ? series.reduce((total, item) => total + (item.skipped ?? 0), 0) : 0

  return (
    <section aria-label="Equity curve" className={`${card} p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {single ? (
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-100">{friendlyName(scopeOptions[0]?.label) ?? 'No journals'}</span>
          ) : (
            <Select
              ariaLabel="Journal"
              value={scopeId ?? ''}
              onChange={onScopeChange}
              options={scopeOptions.map((option, index) => ({
                value: option.id,
                label: friendlyName(option.label),
                meta: option.mode === 'backtest' && !option.id.startsWith('all-') ? 'Backtest' : undefined,
                separatorBefore: index > 0 && scopeOptions[index - 1].id.startsWith('all-') && !option.id.startsWith('all-')
              }))}
            />
          )}
          <div role="group" aria-label="Show as" className={segmentWrap}>
            {Object.keys(MODE_LABEL).map((id) => {
              const enabled = modes[id].enabled
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  aria-disabled={!enabled}
                  title={enabled ? undefined : modes[id].reason}
                  onClick={() => enabled && onModeChange(id)}
                  className={segment(mode === id, !enabled)}
                >
                  {MODE_LABEL[id]}
                </button>
              )
            })}
          </div>
        </div>

        <div role="group" aria-label="Date range" className={segmentWrap}>
          {HOME_RANGES.map((preset) => {
            const locked = rangeExceedsLimit(resolveHomeRange(preset.id, today), analyticsDays, today)
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={rangeId === preset.id}
                title={locked ? 'Longer history is part of Pro' : undefined}
                onClick={() => (locked ? requestUpgrade('analyticsDays') : onRangeChange(preset.id))}
                className={`${segment(rangeId === preset.id)} inline-flex items-center gap-1`}
              >
                {preset.label}
                {locked && <LockIcon className="h-3 w-3 opacity-60" />}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-6 min-h-[5.5rem]">
        {focus && focus.points.length > 0 ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p title={`Equity: ${formatValue(focus.total, { signed: true })}`} className={`text-5xl font-semibold leading-none tracking-tight tabular-nums sm:text-6xl ${hidden ? 'text-zinc-500' : toneOf(focus.total)}`}>
                {formatValue(focus.total, { signed: true })}
              </p>
              {!hidden && range.id !== '1w' && (
                <p className={`text-sm font-medium tabular-nums ${toneOf(delta)}`}>
                  {delta > 0 ? '▲' : delta < 0 ? '▼' : '–'} {formatValue(Math.abs(delta))} this week
                </p>
              )}
            </div>
            <p className={`mt-2 text-sm ${mutedText}`}>
              {multi ? `${friendlyName(focus.label)} · Each journal is shown separately` : friendlyName(focus.label)}
              {' · '}
              {focus.firstKey ? `${formatDateKey(range.from || focus.firstKey)} – ${formatDateKey(focus.endKey)}` : ''}
            </p>
          </>
        ) : (
          <p className={`text-sm ${mutedText}`}>
            {unavailable.length > 0 && series.length === 0 ? 'Add a starting balance to see returns in %.' : `No closed trades ${rangePhrase(rangeId) || 'in this range'} yet. Open trades appear here once they have an exit price.`}
          </p>
        )}
      </div>

      {unavailable.length > 0 && (
        <div className="mt-3 rounded-xl border border-dashed border-zinc-300 p-3 dark:border-white/[0.14]">
          <p className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">
            % shows return on your starting balance. Set it for {unavailable.length === 1 ? 'this journal' : 'these journals'} to draw {unavailable.length === 1 ? 'it' : 'them'}:
          </p>
          <div className="flex flex-col gap-2">
            {unavailable.map((item) => {
              const journal = journalsInScope.find((entry) => entry.id === item.id)
              return journal ? <BalanceEditor key={item.id} journal={journal} onSave={onSaveBalance} /> : null
            })}
          </div>
        </div>
      )}

      {visibleSeries.length > 0 && (
        <div className="mt-4">
          <EquityCurve series={visibleSeries} focusId={focus?.id} formatValue={formatValue} height={300} />
        </div>
      )}

      {noteSkipped > 0 && (
        <p className={`mt-2 text-xs ${mutedText}`}>{noteSkipped} closed {noteSkipped === 1 ? 'trade has' : 'trades have'} no stop loss, so R can’t be worked out for {noteSkipped === 1 ? 'it' : 'them'}.</p>
      )}

      {visibleSeries.length > 0 && (
        <ul className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Journals">
          {visibleSeries.map((item) => {
            const index = series.indexOf(item)
            const isFocus = item.id === focus?.id
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={isFocus}
                  onClick={() => onFocus(item.id)}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 text-xs transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${isFocus ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'}`}
                >
                  <span aria-hidden="true" className="h-0.5 w-4 rounded" style={{ background: seriesColor(index), ...(index >= 2 ? { background: `repeating-linear-gradient(90deg, ${seriesColor(index)} 0 4px, transparent 4px 7px)` } : {}) }} />
                  <span className="max-w-[10rem] truncate">{friendlyName(item.label)}</span>
                  <span className={`font-semibold tabular-nums ${hidden ? '' : toneOf(item.total)}`}>{formatValue(item.total, { signed: true })}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {focus && focus.points.length > 0 && (
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-zinc-200 pt-5 sm:grid-cols-3 lg:grid-cols-5 dark:border-white/[0.09]">
          <StatCell label="Best day" value={focus.bestDay ? formatValue(focus.bestDay.value, { signed: true }) : '-'} tone={focus.bestDay && !hidden ? toneOf(1) : ''} locked={!canSee('bestWorstTrade')} onUnlock={unlock('bestWorstTrade')} />
          <StatCell label="Max drawdown" value={focus.maxDrawdown > 0 ? formatValue(-focus.maxDrawdown) : '-'} locked={!canSee('maxDrawdown')} onUnlock={unlock('maxDrawdown')} />
          <StatCell label="Win rate" value={formatPercent(focus.winRate)} locked={!canSee('winRate')} onUnlock={unlock('winRate')} />
          <StatCell
            label="Expectancy"
            value={focus.rSample > 0 ? formatR(focus.expectancyR) : hidden ? '•••' : '-'}
            locked={!canSee('expectancy')}
            onUnlock={unlock('expectancy')}
          />
          <StatCell label="Profit factor" value={formatRatio(focus.profitFactor)} locked={!canSee('profitFactor')} onUnlock={unlock('profitFactor')} />
        </dl>
      )}
    </section>
  )
}

export default EquityPanel
