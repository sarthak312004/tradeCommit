import { PlusIcon } from '../../utils/Icons.jsx'
import { capitalizeName, plural, typeScale } from './homeFormat'
import { mutedText } from './ui'
import ProfileMenu from '../profile/ProfileMenu'
import { MenuIcon } from '../../utils/Icons.jsx'

function BoltIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M13.2 2 4.5 13.3h6L9.6 22l9-11.6h-6.1L13.2 2Z" />
    </svg>
  )
}

const formatStreakDate = (key) => {
  if (!key) return ''
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function StreakHistory({ streak }) {
  const previous = (streak.previousStreaks ?? []).slice(0, 5)
  return (
    <div className="invisible absolute right-0 top-full z-50 mt-2 w-56 translate-y-1 rounded-xl border border-zinc-300 bg-white p-3 text-left shadow-[0_12px_30px_-12px_rgba(0,0,0,0.35)] opacity-0 transition duration-150 motion-reduce:transition-none group-hover/streak:visible group-hover/streak:translate-y-0 group-hover/streak:opacity-100 group-focus-within/streak:visible group-focus-within/streak:translate-y-0 group-focus-within/streak:opacity-100 dark:border-white/[0.12] dark:bg-panel dark:shadow-black/40">
      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Previous streaks</p>
      {previous.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {previous.map((item) => (
            <li key={`${item.from}-${item.to}`} className="flex items-center justify-between gap-3 text-xs">
              <span className={mutedText}>{item.from === item.to ? formatStreakDate(item.from) : `${formatStreakDate(item.from)} – ${formatStreakDate(item.to)}`}</span>
              <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">{plural(item.days, 'day')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={`mt-1.5 text-xs ${mutedText}`}>No previous streaks yet.</p>
      )}
    </div>
  )
}

function HomeHeader({ greeting, name, dateLabel, streak, weekdaysOnly, onAddTrade, addDisabled, addTitle, openMobileNav }) {
  const streakNote = !streak.todayCounts
    ? 'Weekend: your streak is safe'
    : streak.todayDone
      ? 'You’re in for today'
      : streak.current > 0
        ? 'Journal today to keep it going'
        : 'Journal today to start one'

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 items-center gap-2">
        {openMobileNav && (
          <button
            type="button"
            onClick={openMobileNav}
            aria-label="Open menu"
            title="Open menu"
            className="-ml-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-800 transition-colors hover:bg-black/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 md:hidden dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:ring-sky-400"
          >
            <MenuIcon className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0">
          <p className={`text-xs font-medium ${mutedText}`}>{dateLabel}</p>
          <h1 className={`mt-1 text-zinc-900 dark:text-zinc-50 ${typeScale.display}`}>
            {greeting}{name ? `, ${capitalizeName(name)}` : ''}.
          </h1>
        </div>
      </div>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <div className="group/streak relative flex items-center gap-2.5" tabIndex={0} aria-label={`Current streak ${plural(streak.current, 'day')}. Best streak ${plural(streak.best, 'day')}`}>
          <span aria-hidden="true" className={`flex h-12 w-12 items-center justify-center rounded-full ${streak.todayDone ? 'bg-sky-500/20 text-sky-500' : 'bg-zinc-200 text-zinc-500 dark:bg-white/[0.07] dark:text-zinc-400'}`}>
            <BoltIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-2xl font-semibold leading-none tabular-nums text-zinc-900 dark:text-zinc-50">{streak.current}</p>
            <p className={`mt-1 text-xs ${mutedText}`}>{plural(streak.current, 'day')} streak · best {plural(streak.best, 'day')}</p>
            <p className={`mt-0.5 text-[11px] ${mutedText}`}>{streakNote}</p>
          </div>
          <StreakHistory streak={streak} />
        </div>
        <button
          type="button"
          onClick={onAddTrade}
          disabled={addDisabled}
          title={addTitle}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <PlusIcon className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Add trade</span>
        </button>
        <ProfileMenu />
      </div>
    </header>
  )
}

export { HomeHeader as default }
