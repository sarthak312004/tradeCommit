import { useCallback, useState } from 'react'

// Remembered per browser, like the hide-P&L switch. Everything falls back to a default when storage is unavailable.
const KEY = 'tradecommit:home-prefs:v1'
const DEFAULTS = { scope: null, mode: 'native', range: '3m', weekdaysOnly: false }
const MODES = ['native', 'r', 'pct']
const RANGES = ['1w', '1m', '3m', 'ytd', 'all']

const read = () => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return DEFAULTS
    return {
      scope: typeof raw.scope === 'string' ? raw.scope : null,
      mode: MODES.includes(raw.mode) ? raw.mode : DEFAULTS.mode,
      range: RANGES.includes(raw.range) ? raw.range : DEFAULTS.range,
      weekdaysOnly: raw.weekdaysOnly === true
    }
  } catch {
    return DEFAULTS
  }
}

export function useHomePrefs() {
  const [prefs, setPrefs] = useState(read)

  const update = useCallback((changes) => {
    setPrefs((current) => {
      const next = { ...current, ...changes }
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // storage unavailable (private mode): the choice just isn't remembered
      }
      return next
    })
  }, [])

  return [prefs, update]
}
