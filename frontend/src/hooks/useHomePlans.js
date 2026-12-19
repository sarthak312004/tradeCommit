import { useEffect, useMemo, useState } from 'react'
import { journalPlanApi } from '../services/journalPlanApi'

/**
 * Daily/weekly plans of the given journals, keyed by journal id. Reads through journalPlanApi's own cache, so a
 * plan the trader already opened costs nothing; only the first visit to Home fetches. Failures leave that journal's
 * plans empty (the streak simply counts trades only) instead of blocking the page.
 */
export function useHomePlans(journals) {
  const ids = useMemo(
    () => journals.filter((journal) => journal.mode !== 'backtest' && !String(journal.id).startsWith('pending-')).map((journal) => journal.id),
    [journals]
  )
  const idKey = ids.join('|')
  const [state, setState] = useState({ key: '', plans: {}, loading: ids.length > 0 })

  useEffect(() => {
    if (ids.length === 0) return undefined
    let cancelled = false
    Promise.all(ids.map((id) => journalPlanApi.list(id).then((rows) => [id, rows]).catch(() => [id, []])))
      .then((pairs) => !cancelled && setState({ key: idKey, plans: Object.fromEntries(pairs), loading: false }))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- idKey is the stable identity of `ids`
  }, [idKey])

  const isCurrent = state.key === idKey
  return { plansByJournal: isCurrent ? state.plans : {}, isLoading: ids.length > 0 && !isCurrent }
}
