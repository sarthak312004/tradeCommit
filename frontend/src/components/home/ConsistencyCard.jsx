import { useMemo } from 'react'
import { buildHeatmap, hasGuardrails } from '../../utils/guardrails'
import { formatPercent } from '../../utils/tradeAnalytics'
import { formatDateKey } from '../../utils/tradeAnalytics'
import { ruleAdherence, savedTrades } from '../../utils/homeStats'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { card, mutedText, segment, segmentWrap, subtleBtn } from './ui'
import { friendlyName, typeScale } from './homeFormat'

// Same meaning and colors as the sidebar's Guardrails heatmap (components/sidebar/GuardrailsDrawer.jsx)
const CELL = { green: 'bg-emerald-500', red: 'bg-rose-500', gray: 'bg-zinc-200 dark:bg-white/[0.08]' }
const STATUS_TEXT = { green: 'Passed', red: 'Breached', gray: 'No trades' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const describeCell = (cell) => {
  const day = formatDateKey(cell.dateKey, { withYear: true })
  if (cell.status === 'gray') return `${day}: no trades`
  const trades = `${cell.tradeCount} trade${cell.tradeCount === 1 ? '' : 's'}`
  return cell.status === 'green' ? `${day}: passed, ${trades}` : `${day}: breached (${cell.failures.map((failure) => failure.message).join('; ')})`
}

function ConsistencyCard({ journal, weekdaysOnly, onWeekdaysOnlyChange, onSetupGuardrails }) {
  const compact = useMediaQuery('(max-width: 639px)')
  const weeks = compact ? 14 : 26
  const configured = hasGuardrails(journal?.guardrails)

  const heatmap = useMemo(
    () => (journal ? buildHeatmap(savedTrades(journal), journal.guardrails, { weeks, currency: journal.currency }) : null),
    [journal, weeks]
  )

  if (!journal || !heatmap) {
    return (
      <section aria-label="Consistency" className={`${card} p-6`}>
        <h2 className={`text-zinc-900 dark:text-zinc-100 ${typeScale.title}`}>Consistency</h2>
        <p className={`mt-2 text-sm ${mutedText}`}>Create a journal to see how well you follow your rules.</p>
      </section>
    )
  }

  const counts = { ...heatmap.counts, configured }
  const adherence = ruleAdherence(counts)
  const sessions = counts.green + counts.red

  // Sunday-first columns; weekdays-only keeps Monday to Friday
  const rows = weekdaysOnly ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]
  const columns = heatmap.columns
  const monthLabels = columns.map((column, index) => {
    const month = Number(column[rows[0] === 0 ? 0 : 1].dateKey.slice(5, 7)) - 1
    const previous = index === 0 ? -1 : Number(columns[index - 1][rows[0] === 0 ? 0 : 1].dateKey.slice(5, 7)) - 1
    return month !== previous ? MONTHS[month] : ''
  })

  return (
    <section aria-label="Consistency" className={`${card} flex flex-col p-6`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className={`text-zinc-900 dark:text-zinc-100 ${typeScale.title}`}>Consistency</h2>
          <p className={`mt-0.5 text-sm ${mutedText}`}>Days your guardrails held · last {weeks} weeks · {friendlyName(journal.name)}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-3xl font-semibold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-100">{adherence === null ? '–' : formatPercent(adherence)}</p>
          <p className={`text-xs ${mutedText}`}>{sessions} trading {sessions === 1 ? 'day' : 'days'}</p>
        </div>
      </div>

      <div className="mt-5 overflow-x-auto pb-1">
        <div className="inline-block min-w-full">
          <div aria-hidden="true" className="mb-1.5 grid text-[11px] text-zinc-500 dark:text-zinc-400" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`, gap: 3 }}>
            {monthLabels.map((label, index) => (
              <span key={index} className="overflow-visible whitespace-nowrap">{label}</span>
            ))}
          </div>
          <div role="img" aria-label={`Guardrail consistency heatmap for ${friendlyName(journal.name)} over the last ${weeks} weeks`} className="grid" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`, gap: 3 }}>
            {columns.map((column) => (
              <div key={column[0].dateKey} className="grid gap-[3px]" style={{ gridTemplateRows: `repeat(${rows.length}, 1fr)` }}>
                {rows.map((rowIndex) => {
                  const cell = column[rowIndex]
                  if (cell.future) return <span key={cell.dateKey} className="aspect-square" />
                  const status = configured ? cell.status : 'gray'
                  return (
                    <span
                      key={cell.dateKey}
                      title={configured ? describeCell(cell) : `${formatDateKey(cell.dateKey, { withYear: true })}${cell.tradeCount ? `: ${cell.tradeCount} trades` : ''}`}
                      aria-label={configured ? describeCell(cell) : `${formatDateKey(cell.dateKey, { withYear: true })}: no guardrails are set`}
                      className={`aspect-square min-h-[10px] rounded-[3px] ${CELL[status]}`}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {configured ? (
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
            {['gray', 'green', 'red'].map((status) => (
              <li key={status} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-[3px] ${CELL[status]}`} />
                {STATUS_TEXT[status]} <span className="tabular-nums">{counts[status]}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className={`text-xs ${mutedText}`}>No trades means guardrails are not set yet.</p>
            <button type="button" onClick={onSetupGuardrails} className={subtleBtn}>Set up Guardrails</button>
          </div>
        )}
        <div role="group" aria-label="Days shown" className={segmentWrap}>
          <button type="button" aria-pressed={weekdaysOnly} onClick={() => onWeekdaysOnlyChange(true)} className={segment(weekdaysOnly)}>Weekdays</button>
          <button type="button" aria-pressed={!weekdaysOnly} onClick={() => onWeekdaysOnlyChange(false)} className={segment(!weekdaysOnly)}>7 days</button>
        </div>
      </div>
    </section>
  )
}

export default ConsistencyCard
