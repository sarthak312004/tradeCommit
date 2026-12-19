import { useCallback, useRef, useState } from 'react'
import { formatDueDate } from '../../utils/goals'
import { shiftKey, weekdayOfKey } from '../../utils/homeStats'
import { chipBtn, popover } from './ui'
import { useDismiss } from './useDismiss'

const pad = (value) => String(value).padStart(2, '0')
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

const monthCells = (year, month) => {
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7 // Monday first
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return [...Array(offset).fill(null), ...Array.from({ length: days }, (_, index) => `${year}-${pad(month + 1)}-${pad(index + 1)}`)]
}
const monthTitle = (year, month) => new Date(Date.UTC(year, month, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })

function Arrow({ direction }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
      <path d={direction === 'prev' ? 'm12 5-5 5 5 5' : 'm8 5 5 5-5 5'} />
    </svg>
  )
}

/** A chip that opens a small month calendar with quick picks. `value` and `onChange` use YYYY-MM-DD ('' = none). */
function DatePicker({ value, onChange, today, label = 'Due date', emptyLabel = 'Due date' }) {
  const [open, setOpen] = useState(false)
  const start = value || today
  const [view, setView] = useState({ year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) - 1 })
  const rootRef = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(rootRef, open, close)

  const toggle = () => {
    if (!open) setView({ year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) - 1 })
    setOpen((current) => !current)
  }
  const pick = (key) => {
    onChange(key)
    setOpen(false)
  }
  const step = (delta) =>
    setView(({ year, month }) => {
      const next = month + delta
      return { year: year + Math.floor(next / 12), month: ((next % 12) + 12) % 12 }
    })

  const nextMonday = shiftKey(today, ((8 - weekdayOfKey(today)) % 7) || 7)
  const quick = [
    { label: 'Today', key: today },
    { label: 'Tomorrow', key: shiftKey(today, 1) },
    { label: 'Next week', key: nextMonday }
  ]

  return (
    <div ref={rootRef} className="relative inline-block">
      <button type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={toggle} className={chipBtn(Boolean(value) || open)}>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-3.5 w-3.5">
          <rect x="3" y="4.5" width="14" height="12.5" rx="2.5" />
          <path d="M3 8.5h14M7 3v3M13 3v3" />
        </svg>
        {value ? formatDueDate(value, today) : emptyLabel}
      </button>

      {open && (
        <div role="dialog" aria-label={label} className={`absolute left-0 top-full z-30 mt-1.5 w-[17rem] max-w-[calc(100vw-2rem)] p-3 ${popover}`}>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((item) => (
              <button key={item.label} type="button" onClick={() => pick(item.key)} className={chipBtn(value === item.key)}>{item.label}</button>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between">
            <button type="button" aria-label="Previous month" onClick={() => step(-1)} className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10"><Arrow direction="prev" /></button>
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100">{monthTitle(view.year, view.month)}</p>
            <button type="button" aria-label="Next month" onClick={() => step(1)} className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10"><Arrow direction="next" /></button>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-y-0.5 text-center">
            {DAYS.map((day, index) => <span key={index} aria-hidden="true" className="pb-1 text-[11px] text-zinc-500">{day}</span>)}
            {monthCells(view.year, view.month).map((key, index) => {
              if (!key) return <span key={`blank-${index}`} />
              const past = key < today
              const selected = key === value
              return (
                <button
                  key={key}
                  type="button"
                  disabled={past}
                  aria-label={formatDueDate(key, today) === key ? key : `${key}, ${formatDueDate(key, today)}`}
                  aria-pressed={selected}
                  onClick={() => pick(key)}
                  className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs tabular-nums transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    selected
                      ? 'bg-sky-600 font-semibold text-white'
                      : past
                        ? 'cursor-not-allowed text-zinc-300 dark:text-zinc-700'
                        : `cursor-pointer text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/10 ${key === today ? 'font-semibold text-sky-600 dark:text-sky-300' : ''}`
                  }`}
                >
                  {Number(key.slice(8))}
                </button>
              )
            })}
          </div>

          {value && (
            <button type="button" onClick={() => pick('')} className="mt-2 w-full rounded-lg py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10">Clear date</button>
          )}
        </div>
      )}
    </div>
  )
}

export default DatePicker
