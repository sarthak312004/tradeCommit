import { useCallback, useEffect, useState } from 'react'
import { goalApi } from '../services/goalApi'

const messageOf = (error, fallback) =>
  error instanceof TypeError ? "Can't reach the server. Check your connection and try again." : error?.message || fallback

/** Loads and mutates the signed-in user's goals. Mutations throw so the form can show the server's message. */
export function useGoals() {
  const [goals, setGoals] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    goalApi
      .list()
      .then((rows) => {
        if (cancelled) return
        setGoals(rows)
        setError('')
      })
      .catch((loadError) => !cancelled && setError(messageOf(loadError, 'Could not load your goals')))
      .finally(() => !cancelled && setIsLoading(false))
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  // a different account on this tab must not see the previous account's goals
  useEffect(() => {
    const reload = () => {
      setGoals([])
      setIsLoading(true)
      setReloadKey((key) => key + 1)
    }
    window.addEventListener('auth-state-changed', reload)
    return () => window.removeEventListener('auth-state-changed', reload)
  }, [])

  const createGoal = useCallback(async (goal) => {
    const created = await goalApi.create(goal)
    setGoals((current) => [...current, created])
    return created
  }, [])

  const updateGoal = useCallback(async (goalId, changes) => {
    const updated = await goalApi.update(goalId, changes)
    setGoals((current) => current.map((goal) => (goal.id === goalId ? updated : goal)))
    return updated
  }, [])

  const removeGoal = useCallback(async (goalId) => {
    await goalApi.remove(goalId)
    setGoals((current) => current.filter((goal) => goal.id !== goalId))
  }, [])

  const retry = useCallback(() => {
    setError('')
    setIsLoading(true)
    setReloadKey((key) => key + 1)
  }, [])

  return { goals, isLoading, error, retry, createGoal, updateGoal, removeGoal }
}
