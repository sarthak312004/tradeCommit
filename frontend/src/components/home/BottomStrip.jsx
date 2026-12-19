import { formatPercent } from '../../utils/tradeAnalytics'
import { insightText, nextMilestone, weeksToGo } from '../../utils/homeStats'
import { MASK, makeValueFormatter, plural, typeScale } from './homeFormat'
import { mutedText, subtleBtn } from './ui'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const KIND_WORD = { strategy: 'strategy', setup: 'setup', instrument: 'instrument' }

function Block({ title, children }) {
  return (
    <section aria-label={title} className="min-w-0">
      <h2 className={`text-zinc-600 dark:text-zinc-300 ${typeScale.caption} font-semibold`}>{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function BottomStrip({ streak, weekdaysOnly, bestSetup, bestMonth, mode, currency, hidden, insight, onMakeGoal, onSeeBreakdown }) {
  const milestone = nextMilestone(streak.current)
  const format = makeValueFormatter({ mode, currency, hidden })
  const insightValue = (value, unit) => (hidden ? MASK : unit === 'r' ? makeValueFormatter({ mode: 'r', hidden: false })(value) : makeValueFormatter({ mode: 'native', currency, hidden: false })(value))
  const remainingWeeks = weeksToGo(milestone?.remaining ?? 0, weekdaysOnly)
  const remainingWeekText = remainingWeeks === 0.5 ? 'about half a week' : `about ${remainingWeeks} ${remainingWeeks === 1 ? 'week' : 'weeks'}`

  return (
    <div className="grid gap-8 border-t border-zinc-300 pt-6 md:grid-cols-3 dark:border-white/[0.10]">
      <Block title="Personal bests">
        <dl className="space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <dt className={mutedText}>Longest streak</dt>
            <dd className="font-medium tabular-nums text-zinc-900 dark:text-zinc-100">{plural(streak.best, 'day')}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className={mutedText}>Best {bestSetup ? KIND_WORD[bestSetup.kind] : 'setup'}</dt>
            <dd className="truncate text-right font-medium text-zinc-900 dark:text-zinc-100">{bestSetup ? `${bestSetup.label} · ${formatPercent(bestSetup.winRate)} win` : 'Unlocks after 5 trades'}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className={mutedText}>Best month</dt>
            <dd className={`font-medium tabular-nums ${bestMonth && !hidden ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-zinc-100'}`}>
              {bestMonth ? `${MONTH_NAMES[bestMonth.month]} · ${format(bestMonth.value, { signed: true })}` : '–'}
            </dd>
          </div>
        </dl>
      </Block>

      <Block title="Next badge">
        {milestone ? (
          <>
            <p className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">{plural(milestone.target, 'day')} streak</p>
            <div role="progressbar" aria-valuemin={0} aria-valuemax={milestone.target} aria-valuenow={streak.current} aria-label="Progress to the next streak badge" className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
              <div className="h-full rounded-full bg-sky-500 transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${Math.max(4, milestone.ratio * 100)}%` }} />
            </div>
            <p className={`mt-2 text-xs ${mutedText}`}>{plural(milestone.remaining, 'day')} to go · {remainingWeekText}</p>
          </>
        ) : (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">You have earned every streak badge. Keep it going.</p>
        )}
      </Block>

      <Block title="Noticed in your data">
        {insight ? (
          <>
            <p className="text-base font-medium leading-snug text-zinc-900 dark:text-zinc-100">{insightText(insight, insightValue)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {insight.goal ? (
                <button type="button" onClick={() => onMakeGoal(insight.goal)} className={subtleBtn}>Make it a goal</button>
              ) : (
                <button type="button" onClick={onSeeBreakdown} className={subtleBtn}>See the breakdown</button>
              )}
            </div>
          </>
        ) : (
          <p className={`text-sm ${mutedText}`}>No patterns yet. They appear after about 10 closed trades.</p>
        )}
      </Block>
    </div>
  )
}

export default BottomStrip
