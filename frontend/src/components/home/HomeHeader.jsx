import { PlusIcon } from '../../utils/Icons.jsx'
import { plural } from './homeFormat'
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
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
            {greeting}{name ? `, ${name}` : ''}.
          </h1>
        </div>
      </div>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-2.5" title={weekdaysOnly ? 'Counting weekdays only' : 'Counting every day'}>
          <span aria-hidden="true" className={`flex h-12 w-12 items-center justify-center rounded-full ${streak.todayDone ? 'bg-sky-500/20 text-sky-500' : 'bg-zinc-200 text-zinc-500 dark:bg-white/[0.07] dark:text-zinc-400'}`}>
            <BoltIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-2xl font-semibold leading-none tabular-nums text-zinc-900 dark:text-zinc-50">{streak.current}</p>
            <p className={`mt-1 text-xs ${mutedText}`}>{plural(streak.current, 'day').replace(/^\d+ /, '')} streak · best {streak.best}</p>
            <p className={`mt-0.5 text-[11px] ${mutedText}`}>{streakNote}</p>
          </div>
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
