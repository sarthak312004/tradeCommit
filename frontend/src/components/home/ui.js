// Shared class strings for the Home cards, in the same visual language as the rest of the app.
export const card =
  'rounded-2xl border border-zinc-300 bg-white dark:border-white/[0.10] dark:bg-panel'
export const segmentWrap =
  'inline-flex items-center gap-0.5 rounded-xl border border-zinc-300 bg-zinc-100/70 p-0.5 dark:border-white/[0.10] dark:bg-white/[0.04]'
export const segment = (active, disabled = false) =>
  `h-9 cursor-pointer rounded-[10px] px-3 text-xs font-medium transition-colors duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
    active
      ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/[0.12] dark:text-white dark:shadow-none'
      : disabled
        ? 'cursor-not-allowed text-zinc-400 dark:text-zinc-600'
        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
  }`
export const primaryBtn =
  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white transition-colors duration-150 ease-out hover:bg-sky-500 active:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50'
export const subtleBtn =
  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors duration-150 ease-out hover:bg-zinc-50 active:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.14] dark:bg-panel dark:text-zinc-200 dark:hover:bg-white/[0.06] dark:active:bg-white/[0.10]'
export const inputClass =
  'h-9 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500/40 dark:border-white/[0.14] dark:bg-night dark:text-zinc-100'
export const mutedText = 'text-zinc-600 dark:text-zinc-300'
export const heading = 'text-sm font-semibold text-zinc-900 dark:text-zinc-100'
// Floating panels (custom dropdowns, date picker, row menu) and the small "chip" buttons that open them.
export const popover =
  'rounded-xl border border-zinc-200 bg-white p-1 shadow-lg ring-1 ring-black/5 dark:border-white/[0.12] dark:bg-panel dark:ring-white/[0.04]'
export const chipBtn = (active = false) =>
  `inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50 ${
    active
      ? 'border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300'
      : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-white/[0.12] dark:bg-transparent dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
  }`
export const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
