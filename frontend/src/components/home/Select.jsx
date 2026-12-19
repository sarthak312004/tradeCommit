import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { CheckIcon } from '../../utils/Icons.jsx'
import { popover } from './ui'
import { useDismiss } from './useDismiss'

function Chevron({ open }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>
      <path d="m5 8 5 5 5-5" />
    </svg>
  )
}

const TRIGGER = {
  field: 'h-9 w-full rounded-xl px-3 text-sm',
  compact: 'h-9 max-w-[15rem] rounded-xl pl-3 pr-2.5 text-sm font-medium',
  chip: 'h-8 rounded-lg px-2.5 text-xs font-medium'
}

/**
 * A themed dropdown in place of the browser's <select>.
 *   options  [{ value, label, meta?, separatorBefore? }]   `meta` is a small muted tag on the right ("Backtest")
 *   variant  field (full width, for forms) | compact (toolbars) | chip (small, next to other chips)
 * Keyboard: arrows, Home/End, Enter or Space to pick, Escape to close, and typing jumps to a matching option.
 */
function Select({ value, onChange, options, ariaLabel, id, variant = 'compact', align = 'left', placeholder = 'Select', disabled = false, className = '' }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [up, setUp] = useState(false)
  const [shown, setShown] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const listRef = useRef(null)
  const typed = useRef({ text: '', at: 0 })
  const listId = useId()

  const selectedIndex = options.findIndex((option) => option.value === value)
  const selected = options[selectedIndex]
  const close = useCallback(() => setOpen(false), [])
  useDismiss(rootRef, open, close)

  useEffect(() => {
    if (!open) return undefined
    const frame = window.requestAnimationFrame(() => setShown(true))
    return () => {
      window.cancelAnimationFrame(frame)
      setShown(false)
    }
  }, [open])

  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const openMenu = () => {
    if (disabled || options.length === 0) return
    const rect = buttonRef.current?.getBoundingClientRect()
    if (rect) {
      const below = window.innerHeight - rect.bottom
      setUp(below < 260 && rect.top > below)
    }
    setActive(Math.max(selectedIndex, 0))
    setOpen(true)
  }

  const choose = (index) => {
    const option = options[index]
    if (!option) return
    if (option.value !== value) onChange(option.value)
    setOpen(false)
    buttonRef.current?.focus()
  }

  const onKeyDown = (event) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault()
        openMenu()
      }
      return
    }
    const last = options.length - 1
    if (event.key === 'ArrowDown') setActive((index) => Math.min(last, index + 1))
    else if (event.key === 'ArrowUp') setActive((index) => Math.max(0, index - 1))
    else if (event.key === 'Home') setActive(0)
    else if (event.key === 'End') setActive(last)
    else if (event.key === 'Enter' || event.key === ' ') choose(active)
    else if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now()
      typed.current = { text: now - typed.current.at > 700 ? event.key.toLowerCase() : typed.current.text + event.key.toLowerCase(), at: now }
      const hit = options.findIndex((option) => String(option.label).toLowerCase().startsWith(typed.current.text))
      if (hit >= 0) setActive(hit)
      return
    } else return
    event.preventDefault()
  }

  return (
    <div ref={rootRef} className={`relative ${variant === 'field' ? 'w-full' : 'inline-block'} ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        className={`flex cursor-pointer items-center justify-between gap-2 border bg-white text-left text-zinc-800 outline-none transition hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-panel dark:text-zinc-100 dark:hover:bg-white/[0.06] ${
          open ? 'border-sky-500 ring-1 ring-sky-500/30' : 'border-zinc-300 dark:border-white/[0.12]'
        } ${TRIGGER[variant]}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={`truncate ${selected ? '' : 'text-zinc-500'}`}>{selected ? selected.label : placeholder}</span>
          {selected?.meta && <span className="shrink-0 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-white/[0.08] dark:text-zinc-400">{selected.meta}</span>}
        </span>
        <Chevron open={open} />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className={`subtle-scrollbar absolute z-30 max-h-64 w-max min-w-full max-w-[min(20rem,calc(100vw-2rem))] overflow-y-auto transition duration-100 motion-reduce:transition-none ${popover} ${align === 'right' ? 'right-0' : 'left-0'} ${up ? 'bottom-full mb-1.5 origin-bottom' : 'top-full mt-1.5 origin-top'} ${shown ? 'translate-y-0 scale-100 opacity-100' : `${up ? 'translate-y-1' : '-translate-y-1'} scale-[0.98] opacity-0`}`}
        >
          {options.map((option, index) => {
            const isSelected = index === selectedIndex
            return (
              <li key={option.value} role="presentation" className={option.separatorBefore && index > 0 ? 'mt-1 border-t border-zinc-200 pt-1 dark:border-white/[0.09]' : ''}>
                <div
                  role="option"
                  aria-selected={isSelected}
                  data-active={index === active}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(index)}
                  className={`flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-sm transition-colors duration-150 ${index === active ? 'bg-zinc-100 dark:bg-white/[0.07]' : ''} ${isSelected ? 'font-medium text-zinc-900 dark:text-zinc-50' : 'text-zinc-700 dark:text-zinc-300'}`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate">{option.label}</span>
                    {option.meta && <span className="shrink-0 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-white/[0.08] dark:text-zinc-400">{option.meta}</span>}
                  </span>
                  <CheckIcon className={`h-3.5 w-3.5 shrink-0 text-sky-500 ${isSelected ? '' : 'invisible'}`} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default Select
