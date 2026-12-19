import { formatMoney, formatR } from '../../utils/tradeAnalytics'

export const MASK = '•••'

const signOf = (value) => (value > 0 ? '+' : value < 0 ? '-' : '')

/**
 * Renders one reading of the equity curve in the chosen unit.
 *   native  money in `currency`      r  R multiples      pct  percent of the starting balance
 * `hidden` (the shared "hide P&L" switch) masks every performance number.
 */
export const makeValueFormatter = ({ mode, currency, hidden }) => (value, { signed = false, compact = false } = {}) => {
  if (hidden) return compact ? '' : MASK
  if (value === null || value === undefined || Number.isNaN(value)) return '-'
  if (mode === 'r') {
    const text = formatR(Math.abs(value))
    return value < 0 && Math.abs(value) >= 0.005 ? `-${text}` : signed && value > 0 ? `+${text}` : text
  }
  if (mode === 'pct') {
    const digits = compact || Math.abs(value) >= 100 ? 0 : 1
    const rounded = Number(Math.abs(value).toFixed(digits))
    return `${rounded === 0 ? '' : signOf(value) === '-' ? '-' : signed ? signOf(value) : ''}${rounded}%`
  }
  return formatMoney(value, { currency, signed, compact })
}

export const MODE_LABEL = { native: 'Native', r: 'R', pct: '%' }

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
