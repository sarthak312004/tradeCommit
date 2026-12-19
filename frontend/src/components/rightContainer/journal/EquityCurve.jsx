import { useEffect, useId, useRef, useState } from 'react'
import { formatDateKey, formatMoney } from '../../../utils/tradeAnalytics'
import { seriesColor } from './seriesColors'

const HEIGHT = 260
const MARGIN = { top: 14, right: 12, bottom: 26, left: 56 }

/* ---------- geometry helpers ---------- */

// monotone cubic interpolation (Fritsch-Carlson): smooth, never overshoots the data
const monotonePath = (points) => {
  const n = points.length
  if (n === 0) return ''
  if (n === 1) return `M${points[0].x},${points[0].y}`

  const dx = []
  const slope = []
  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = points[i + 1].x - points[i].x
    slope[i] = (points[i + 1].y - points[i].y) / dx[i]
  }

  const tangent = [slope[0]]
  for (let i = 1; i < n - 1; i += 1) {
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2
  }
  tangent[n - 1] = slope[n - 2]

  for (let i = 0; i < n - 1; i += 1) {
    if (slope[i] === 0) {
      tangent[i] = 0
      tangent[i + 1] = 0
      continue
    }
    const a = tangent[i] / slope[i]
    const b = tangent[i + 1] / slope[i]
    const magnitude = a * a + b * b
    if (magnitude > 9) {
      const scale = 3 / Math.sqrt(magnitude)
      tangent[i] = scale * a * slope[i]
      tangent[i + 1] = scale * b * slope[i]
    }
  }

  let path = `M${points[0].x},${points[0].y}`
  for (let i = 0; i < n - 1; i += 1) {
    const step = dx[i] / 3
    path += ` C${points[i].x + step},${points[i].y + tangent[i] * step} ${points[i + 1].x - step},${points[i + 1].y - tangent[i + 1] * step} ${points[i + 1].x},${points[i + 1].y}`
  }
  return path
}

// 3-5 "nice" ticks that always include the zero line
const buildTicks = (min, max) => {
  const span = max - min || Math.abs(max) || 1
  const rawStep = span / 4
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const normalised = rawStep / magnitude
  const step = (normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10) * magnitude
  let start = Math.floor(min / step) * step
  let end = Math.ceil(max / step) * step
  // every trade breakeven: min = max = 0 would give a single tick and draw the line on the bottom edge
  if (start === end) {
    start -= step
    end += step
  }
  const ticks = []
  for (let value = start; value <= end + step / 2; value += step) ticks.push(Math.abs(value) < step / 1000 ? 0 : Number(value.toPrecision(12)))
  return ticks
}

function useElementWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    // ResizeObserver reports the initial size as soon as it starts observing
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return [ref, width]
}

/* ---------- component ---------- */

function SingleEquityCurve({ points, currency }) {
  const money = (value, options) => formatMoney(value, { currency, ...options })
  const gradientId = useId()
  const [containerRef, width] = useElementWidth()
  const [activeIndex, setActiveIndex] = useState(null)

  const innerWidth = Math.max(width - MARGIN.left - MARGIN.right, 0)
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom

  const values = points.map((point) => point.value)
  const dataMin = Math.min(0, ...values)
  const dataMax = Math.max(0, ...values)
  const pad = (dataMax - dataMin || 1) * 0.08
  const ticks = buildTicks(dataMin - (dataMin < 0 ? pad : 0), dataMax + (dataMax > 0 ? pad : 0))
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]

  const x = (index) => MARGIN.left + (points.length === 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth)
  const y = (value) => MARGIN.top + (1 - (value - yMin) / (yMax - yMin || 1)) * innerHeight

  const coords = points.map((point, index) => ({ x: x(index), y: y(point.value) }))
  const linePath = monotonePath(coords)
  const areaPath = coords.length > 1 ? `${linePath} L${coords[coords.length - 1].x},${MARGIN.top + innerHeight} L${coords[0].x},${MARGIN.top + innerHeight} Z` : ''

  // x labels: first trade, middle, last trade (dates only; spaced so they never collide)
  const labelIndexes = points.length > 5 ? [1, Math.round((points.length - 1) / 2), points.length - 1] : points.length > 2 ? [1, points.length - 1] : [points.length - 1]
  const xLabels = [...new Set(labelIndexes)].map((index) => ({ index, text: formatDateKey(points[index].label) }))

  const handlePointerMove = (event) => {
    if (!innerWidth || points.length < 2) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - bounds.left - MARGIN.left) / innerWidth
    setActiveIndex(Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1)))))
  }

  const active = activeIndex === null ? null : points[activeIndex]
  const activeX = activeIndex === null ? 0 : x(activeIndex)
  const flip = activeX > MARGIN.left + innerWidth * 0.62
  const finalValue = points[points.length - 1].value
  const summary = `Equity curve across ${points.length - 1} closed trades, ending at ${money(finalValue)}`

  return (
    <div ref={containerRef} className="relative w-full text-sky-500 dark:text-sky-400" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={summary}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setActiveIndex(null)}
          className="block touch-pan-y overflow-visible"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* grid + y axis */}
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={MARGIN.left + innerWidth}
                y1={y(tick)}
                y2={y(tick)}
                strokeDasharray={tick === 0 ? '3 4' : undefined}
                className={tick === 0 ? 'stroke-zinc-300 dark:stroke-white/20' : 'stroke-zinc-300 dark:stroke-white/[0.09]'}
              />
              <text x={MARGIN.left - 10} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-zinc-500 text-[11px] dark:fill-zinc-400" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {money(tick, { compact: true })}
              </text>
            </g>
          ))}

          {/* x axis */}
          {xLabels.map(({ index, text }) => (
            <text
              key={index}
              x={x(index)}
              y={HEIGHT - 6}
              textAnchor={index === points.length - 1 ? 'end' : index === 1 && points.length > 5 ? 'start' : 'middle'}
              className="fill-zinc-500 text-[11px] dark:fill-zinc-400"
            >
              {text}
            </text>
          ))}

          {/* curve */}
          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
          <path d={linePath} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />

          {/* hover read-out */}
          {active && (
            <g pointerEvents="none">
              <line x1={activeX} x2={activeX} y1={MARGIN.top} y2={MARGIN.top + innerHeight} className="stroke-zinc-300 dark:stroke-white/20" />
              <circle cx={activeX} cy={y(active.value)} r="4" fill="currentColor" className="stroke-white dark:stroke-panel" strokeWidth="2" />
            </g>
          )}
        </svg>
      )}

      {active && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs shadow-lg dark:border-white/[0.14] dark:bg-panel-hi"
          style={{ left: flip ? undefined : activeX + 12, right: flip ? width - activeX + 12 : undefined }}
        >
          <p className="text-zinc-600 dark:text-zinc-300">{active.trade ? formatDateKey(active.label, { withYear: true }) : 'Start'}</p>
          <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">Net P&amp;L</p>
          <p className="text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{money(active.value, { signed: true })}</p>
          {active.trade && (
            <p className="mt-1 text-zinc-600 dark:text-zinc-300">{active.trade.symbol}</p>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------- multi-series curve (Home page) ---------- */

const DAY_MS = 86400000
const dayNumber = (key) => {
  const [year, month, day] = key.split('-').map(Number)
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS)
}
const keyFromDay = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10)

// the series' value on a day: its last point on or before that day (null before the series starts)
const valueOnDay = (points, key) => {
  if (!points.length || key < points[0].label) return null
  let found = points[0]
  for (const point of points) {
    if (point.label <= key) found = point
    else break
  }
  return found
}

const CURVE_STYLES = `
@keyframes tc-curve-draw { from { stroke-dashoffset: 1 } to { stroke-dashoffset: 0 } }
@keyframes tc-curve-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes tc-curve-pulse { 0% { transform: scale(1); opacity: .55 } 100% { transform: scale(3.2); opacity: 0 } }
.tc-curve-line { stroke-dasharray: 1; animation: tc-curve-draw 900ms cubic-bezier(.22,.7,.2,1) both }
.tc-curve-area { animation: tc-curve-fade 900ms ease-out both }
.tc-curve-pulse { transform-box: fill-box; transform-origin: center; animation: tc-curve-pulse 2.2s ease-out infinite }
@media (prefers-reduced-motion: reduce) { .tc-curve-line, .tc-curve-area, .tc-curve-pulse { animation: none } }
`

/**
 * One line per series on a shared date axis; each series keeps its own values (the parent decides the unit).
 * series: [{ id, label, points: [{ label: 'YYYY-MM-DD', value, trades? }] }]
 * formatValue(value, { signed, compact }) renders an axis label or a reading.
 */
function MultiSeriesCurve({ series, focusId = null, formatValue, height = 300, ariaLabel }) {
  const gradientId = useId()
  const glowId = useId()
  const [containerRef, width] = useElementWidth()
  const [hoverDay, setHoverDay] = useState(null)

  const drawable = series.filter((item) => item.points.length > 0)
  const margin = { top: 18, right: 16, bottom: 30, left: width > 0 && width < 480 ? 48 : 60 }
  const innerWidth = Math.max(width - margin.left - margin.right, 0)
  const innerHeight = height - margin.top - margin.bottom

  const days = drawable.flatMap((item) => item.points.map((point) => dayNumber(point.label)))
  const minDay = days.length ? Math.min(...days) : 0
  const maxDay = days.length ? Math.max(...days) : 1
  const spanDays = Math.max(1, maxDay - minDay)

  const values = drawable.flatMap((item) => item.points.map((point) => point.value))
  const dataMin = Math.min(0, ...values)
  const dataMax = Math.max(0, ...values)
  const pad = (dataMax - dataMin || 1) * 0.1
  const ticks = buildTicks(dataMin - (dataMin < 0 ? pad : 0), dataMax + (dataMax > 0 ? pad : 0))
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]

  const x = (day) => margin.left + ((day - minDay) / spanDays) * innerWidth
  const y = (value) => margin.top + (1 - (value - yMin) / (yMax - yMin || 1)) * innerHeight

  if (drawable.length === 0) return <div ref={containerRef} style={{ height }} />

  const focus = drawable.find((item) => item.id === focusId) ?? drawable[0]
  const ordered = [...drawable.filter((item) => item !== focus), focus] // the focused line is drawn last, on top
  const colorOf = (item) => seriesColor(series.indexOf(item))

  const build = (item) => {
    const coords = item.points.map((point) => ({ x: x(dayNumber(point.label)), y: y(point.value) }))
    const line = monotonePath(coords)
    const area = coords.length > 1 ? `${line} L${coords[coords.length - 1].x},${margin.top + innerHeight} L${coords[0].x},${margin.top + innerHeight} Z` : ''
    return { coords, line, area }
  }

  // four evenly spaced date labels, the first and last anchored to the plot edges
  const labelDays = spanDays < 3 ? [minDay, maxDay] : [0, 1, 2, 3].map((step) => Math.round(minDay + (spanDays * step) / 3))
  const xLabels = [...new Set(labelDays)].map((day, index, all) => ({ day, text: formatDateKey(keyFromDay(day)), anchor: index === 0 ? 'start' : index === all.length - 1 ? 'end' : 'middle' }))

  const handlePointerMove = (event) => {
    if (!innerWidth) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - bounds.left - margin.left) / innerWidth
    setHoverDay(Math.min(maxDay, Math.max(minDay, Math.round(minDay + ratio * spanDays))))
  }

  const hoverKey = hoverDay === null ? null : keyFromDay(hoverDay)
  const hoverX = hoverDay === null ? 0 : x(hoverDay)
  const flip = hoverX > margin.left + innerWidth * 0.6
  const readings = hoverKey
    ? drawable.map((item) => ({ item, point: valueOnDay(item.points, hoverKey) })).filter((reading) => reading.point)
    : []

  const summary =
    ariaLabel ?? `Equity curve with ${drawable.length} ${drawable.length === 1 ? 'line' : 'lines'}: ${drawable.map((item) => `${item.label} ending at ${formatValue(item.points[item.points.length - 1].value, { signed: true })}`).join('; ')}`
  const focusShape = build(focus)
  const focusEnd = focusShape.coords[focusShape.coords.length - 1]

  return (
    <div ref={containerRef} className="relative w-full" style={{ height }}>
      <style>{CURVE_STYLES}</style>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={summary}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverDay(null)}
          className="block touch-pan-y overflow-visible"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={colorOf(focus)} stopOpacity="0.28" />
              <stop offset="100%" stopColor={colorOf(focus)} stopOpacity="0" />
            </linearGradient>
            <filter id={glowId} x="-5%" y="-30%" width="110%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={margin.left}
                x2={margin.left + innerWidth}
                y1={y(tick)}
                y2={y(tick)}
                strokeDasharray={tick === 0 ? '3 4' : undefined}
                className={tick === 0 ? 'stroke-zinc-400 dark:stroke-white/25' : 'stroke-zinc-300 dark:stroke-white/[0.07]'}
              />
              <text x={margin.left - 10} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-zinc-500 text-[11px] dark:fill-zinc-400" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatValue(tick, { compact: true, signed: tick > 0 })}
              </text>
            </g>
          ))}

          {xLabels.map(({ day, text, anchor }) => (
            <text key={day} x={x(day)} y={height - 8} textAnchor={anchor} className="fill-zinc-500 text-[11px] dark:fill-zinc-400">
              {text}
            </text>
          ))}

          {focusShape.area && <path key={`area-${focus.id}-${focus.points.length}`} d={focusShape.area} fill={`url(#${gradientId})`} className="tc-curve-area" />}

          {ordered.map((item) => {
            const isFocus = item === focus
            const index = series.indexOf(item)
            const shape = isFocus ? focusShape : build(item)
            const dashed = index >= 2
            return (
              <path
                key={`${item.id}-${item.points.length}-${item.points[item.points.length - 1].value}`}
                d={shape.line}
                pathLength={dashed ? undefined : 1}
                fill="none"
                stroke={colorOf(item)}
                strokeWidth={isFocus ? 2.6 : 1.6}
                strokeOpacity={isFocus ? 1 : 0.8}
                strokeDasharray={dashed ? '5 4' : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                filter={isFocus ? `url(#${glowId})` : undefined}
                className={dashed ? 'tc-curve-area' : 'tc-curve-line'}
              />
            )
          })}

          {/* the live end of the focused line */}
          {focusEnd && hoverDay === null && (
            <g pointerEvents="none">
              <circle cx={focusEnd.x} cy={focusEnd.y} r="4" fill={colorOf(focus)} className="tc-curve-pulse" />
              <circle cx={focusEnd.x} cy={focusEnd.y} r="4.5" fill={colorOf(focus)} className="stroke-white dark:stroke-panel" strokeWidth="2" />
            </g>
          )}

          {hoverKey && (
            <g pointerEvents="none">
              <line x1={hoverX} x2={hoverX} y1={margin.top} y2={margin.top + innerHeight} className="stroke-zinc-400 dark:stroke-white/25" strokeDasharray="3 3" />
              {readings.map(({ item, point }) => (
                <circle key={item.id} cx={hoverX} cy={y(point.value)} r="4" fill={colorOf(item)} className="stroke-white dark:stroke-panel" strokeWidth="2" />
              ))}
            </g>
          )}
        </svg>
      )}

      {hoverKey && readings.length > 0 && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-40 rounded-xl border border-zinc-300 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-white/[0.14] dark:bg-panel-hi/95"
          style={{ left: flip ? undefined : hoverX + 14, right: flip ? width - hoverX + 14 : undefined }}
        >
          <p className="font-medium text-zinc-700 dark:text-zinc-200">{formatDateKey(hoverKey, { withYear: true })}</p>
          <ul className="mt-1.5 space-y-1">
            {readings.map(({ item, point }) => (
              <li key={item.id} className="flex items-center justify-between gap-4">
                <span className="flex min-w-0 items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorOf(item) }} />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{formatValue(point.value, { signed: true })}</span>
              </li>
            ))}
          </ul>
          {readings.length === 1 && readings[0].point.trades > 0 && (
            <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              {readings[0].point.trades} {readings[0].point.trades === 1 ? 'trade' : 'trades'} that day
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Equity curve. Without `series` it is the single-journal Analysis curve (`points` + `currency`), exactly as before.
 * With `series` it draws one line per series on a shared date axis (used by the Home page); see MultiSeriesCurve.
 */
function EquityCurve({ series, ...props }) {
  return series ? <MultiSeriesCurve series={series} {...props} /> : <SingleEquityCurve {...props} />
}

export default EquityCurve
