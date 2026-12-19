import { plural } from './homeFormat'
import { mutedText } from './ui'

const chip = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500'
const chipNeutral = `${chip} border-zinc-300 bg-white text-zinc-700 dark:border-white/[0.12] dark:bg-panel dark:text-zinc-200`
const chipWarn = `${chip} border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300`
const chipAction = `${chipNeutral} cursor-pointer hover:bg-zinc-50 dark:hover:bg-white/[0.06]`

function TodayRow({ planStatus, onOpenPlan, attention, mentor, deepModeOn, onToggleDeepMode }) {
  const warnings = []
  if (attention.failedSaves > 0) warnings.push(`${plural(attention.failedSaves, 'trade')} not saved`)
  if (attention.openWithoutStop > 0) warnings.push(`${plural(attention.openWithoutStop, 'open trade')} without a valid stop`)
  if (attention.readOnlyJournals > 0) warnings.push(
    attention.readOnlyJournals === 1
      ? '1 journal is read-only'
      : `${attention.readOnlyJournals} journals are read-only`
  )

  return (
    <section aria-label="Today" className="flex flex-wrap items-center gap-2">
      <span className={`mr-1 text-xs font-medium ${mutedText}`}>Today</span>
      {planStatus !== null && (
        <button type="button" onClick={onOpenPlan} className={chipAction}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${planStatus ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
          {planStatus ? 'Plan written' : 'No plan yet'}
        </button>
      )}
      <span className={chipNeutral}>{attention.openTrades === 0 ? 'No open trades' : plural(attention.openTrades, 'open trade')}</span>
      <button type="button" aria-pressed={deepModeOn} onClick={onToggleDeepMode} className={chipAction}>
        Deep Mode {deepModeOn ? 'on' : 'off'}
      </button>
      {mentor && !mentor.completed && (
        <span className={chipNeutral}>AI Mentor unlocks at {mentor.target} trades · {mentor.count}/{mentor.target}</span>
      )}
      {warnings.map((text) => (
        <span key={text} role="status" className={chipWarn}>{text}</span>
      ))}
    </section>
  )
}

export default TodayRow
