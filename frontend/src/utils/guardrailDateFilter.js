// Tiny shared store: the sidebar heatmap sets a day, the Recent trades list reads it.
// Scoped to one journal so switching journals never leaves a stale filter behind. Not persisted on purpose.
let state = { journalId: null, dateKey: null }
const listeners = new Set()

const emit = () => listeners.forEach((listener) => listener())

export const subscribeGuardrailDate = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const getGuardrailDateFilter = () => state

export const setGuardrailDateFilter = (journalId, dateKey) => {
  if (state.journalId === journalId && state.dateKey === dateKey) return
  state = { journalId, dateKey }
  emit()
}

export const clearGuardrailDateFilter = () => setGuardrailDateFilter(null, null)
