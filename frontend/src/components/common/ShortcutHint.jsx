const keyClass = 'rounded border border-zinc-300 px-1 py-px font-sans text-[10px] text-zinc-500 dark:border-white/[0.16] dark:text-zinc-400'

/** Small Escape-to-close reminder for form footers. */
function ShortcutHint({ className = '' }) {
  return (
    <p className={`text-[11px] text-zinc-400 dark:text-zinc-500 ${className}`}>
      <kbd className={keyClass}>Esc</kbd> to close
    </p>
  )
}

export default ShortcutHint
