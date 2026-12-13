const TAG_TONES = [
  'bg-amber-100/70 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200',
  'bg-emerald-100/70 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200',
  'bg-sky-100/70 text-sky-800 dark:bg-sky-400/10 dark:text-sky-200',
  'bg-indigo-100/70 text-indigo-800 dark:bg-indigo-400/10 dark:text-indigo-200',
  'bg-violet-100/70 text-violet-800 dark:bg-violet-400/10 dark:text-violet-200',
  'bg-rose-100/70 text-rose-800 dark:bg-rose-400/10 dark:text-rose-200',
  'bg-teal-100/70 text-teal-800 dark:bg-teal-400/10 dark:text-teal-200',
  'bg-cyan-100/70 text-cyan-800 dark:bg-cyan-400/10 dark:text-cyan-200'
]

export const tagToneClass = (tag) => {
  let hash = String(tag).length * 13
  for (const character of String(tag)) hash = (hash * 31 + character.charCodeAt(0)) | 0
  return TAG_TONES[(hash >>> 0) % TAG_TONES.length]
}

export const hoverRevealClass = [
  'grid grid-rows-[0fr] opacity-0 pointer-events-none transition-[grid-template-rows,opacity] duration-150',
  'group-hover/row:grid-rows-[1fr] group-hover/row:pointer-events-auto group-hover/row:opacity-100',
  'group-focus-within/row:grid-rows-[1fr] group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100',
  '[@media(hover:none)]:grid-rows-[1fr] [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100'
].join(' ')
