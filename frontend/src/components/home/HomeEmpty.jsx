import { card, mutedText, primaryBtn } from './ui'

const STEPS = [
  ['Create a journal', 'Live for real trades, backtest for practice. Each journal keeps its own currency.'],
  ['Log a trade', 'Entry, exit and a stop loss are enough to start seeing results.'],
  ['Come back here', 'Your equity curve, streak, guardrail heatmap and goals fill in as you log.']
]

function HomeEmpty({ hasJournal, onCreateJournal, onAddTrade, readOnly }) {
  return (
    <section aria-label="Get started" className={`${card} p-6 sm:p-10`}>
      <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">{hasJournal ? 'Log your first trade' : 'Create your first journal'}</h2>
      <p className={`mt-2 max-w-xl text-sm ${mutedText}`}>
        {hasJournal ? 'Your home page turns into a dashboard as soon as you have a closed trade.' : 'Everything on this page is built from your journals. Start with one.'}
      </p>
      <ol className="mt-6 grid gap-4 sm:grid-cols-3">
        {STEPS.map(([title, body], index) => (
          <li key={title} className="rounded-xl border border-zinc-200 p-4 dark:border-white/[0.09]">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"><span className="mr-2 text-sky-600 dark:text-sky-400">{index + 1}.</span>{title}</p>
            <p className={`mt-1.5 text-xs leading-relaxed ${mutedText}`}>{body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6">
        {hasJournal ? (
          <button type="button" onClick={onAddTrade} disabled={readOnly} className={primaryBtn}>+ Add trade</button>
        ) : (
          <button type="button" onClick={onCreateJournal} className={primaryBtn}>Create journal</button>
        )}
      </div>
    </section>
  )
}

export default HomeEmpty
