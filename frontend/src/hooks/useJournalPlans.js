import { useCallback, useEffect, useMemo, useState } from 'react'
import { journalPlanApi } from '../services/journalPlanApi'

/** Loads and mutates the daily and weekly plans owned by one journal. */
export function useJournalPlans(journalId) {
  const [state, setState] = useState(() => ({
    journalId: journalId ?? null,
    entries: [],
    isLoading: Boolean(journalId),
    error: ''
  }))

  useEffect(() => {
    if (!journalId) return undefined

    let cancelled = false
    journalPlanApi.list(journalId)
      .then((rows) => {
        if (!cancelled) setState({ journalId, entries: rows, isLoading: false, error: '' })
      })
      .catch((loadError) => {
        if (!cancelled) setState({ journalId, entries: [], isLoading: false, error: loadError.message || 'Could not load plans' })
      })

    return () => { cancelled = true }
  }, [journalId])

  const isCurrentJournal = state.journalId === journalId
  const entries = useMemo(() => (isCurrentJournal ? state.entries : []), [isCurrentJournal, state.entries])
  const isLoading = journalId ? (!isCurrentJournal || state.isLoading) : false
  const error = isCurrentJournal ? state.error : ''

  const addEntry = useCallback(async (entry, prepare = async () => entry) => {
    const pendingId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    setState((current) => current.journalId === journalId
      ? { ...current, error: '', entries: [...current.entries, { ...entry, id: pendingId, syncState: 'saving' }] }
      : current)
    try {
      const ready = await prepare()
      const created = await journalPlanApi.create(journalId, { ...entry, ...ready })
      setState((current) => current.journalId === journalId
        ? { ...current, entries: current.entries.map((item) => item.id === pendingId ? created : item) }
        : current)
      return created
    } catch (saveError) {
      setState((current) => current.journalId === journalId
        ? { ...current, error: saveError.message || 'Could not save plan', entries: current.entries.filter((item) => item.id !== pendingId) }
        : current)
      throw saveError
    }
  }, [journalId])

  const updateEntry = useCallback(async (entryId, entry, prepare = async () => entry) => {
    const previous = entries.find((item) => item.id === entryId)
    setState((current) => current.journalId === journalId
      ? { ...current, error: '', entries: current.entries.map((item) => item.id === entryId ? { ...item, ...entry, syncState: 'saving' } : item) }
      : current)
    try {
      const ready = await prepare()
      const updated = await journalPlanApi.update(journalId, entryId, { ...entry, ...ready })
      setState((current) => current.journalId === journalId
        ? { ...current, entries: current.entries.map((item) => item.id === entryId ? updated : item) }
        : current)
      return updated
    } catch (saveError) {
      setState((current) => current.journalId === journalId
        ? {
          ...current,
          error: saveError.message || 'Could not save plan',
          entries: previous
            ? current.entries.map((item) => item.id === entryId ? previous : item)
            : current.entries
        }
        : current)
      throw saveError
    }
  }, [entries, journalId])

  const removeEntry = useCallback(async (entryId) => {
    await journalPlanApi.remove(journalId, entryId)
    setState((current) => current.journalId === journalId
      ? { ...current, entries: current.entries.filter((item) => item.id !== entryId) }
      : current)
  }, [journalId])

  const uploadImage = useCallback((file) => journalPlanApi.uploadImage(journalId, file), [journalId])

  return { entries, isLoading, error, addEntry, updateEntry, removeEntry, uploadImage }
}
