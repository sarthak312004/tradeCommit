import { useCallback, useEffect, useRef, useState } from 'react'

export function useDebouncedAutosave(save, delay = 600) {
  const saveRef = useRef(save)
  const timerRef = useRef(null)
  const runningRef = useRef(null)
  const queuedRef = useRef(false)
  const mountedRef = useRef(true)
  const flushRef = useRef(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  useEffect(() => {
    saveRef.current = save
  }, [save])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearTimeout(timerRef.current)
    }
  }, [])

  const flush = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = null
    queuedRef.current = true
    if (runningRef.current) {
      const activeSave = runningRef.current
      return activeSave.then(() => queuedRef.current ? flushRef.current?.() : true)
    }

    const operation = (async () => {
      while (queuedRef.current) {
        queuedRef.current = false
        if (mountedRef.current) setStatus('saving')
        try {
          await saveRef.current()
          if (mountedRef.current) {
            setStatus('saved')
            setError('')
          }
        } catch (saveError) {
          queuedRef.current = false
          if (mountedRef.current) {
            setStatus('error')
            setError(saveError?.message || 'Autosave failed. Your changes are still available to retry.')
          }
          return false
        }
      }
      return true
    })()
    const trackedOperation = operation.finally(() => {
      if (runningRef.current === trackedOperation) runningRef.current = null
      if (queuedRef.current && mountedRef.current) void flushRef.current?.()
    })
    runningRef.current = trackedOperation
    return trackedOperation
  }, [])

  useEffect(() => {
    flushRef.current = flush
  }, [flush])

  const schedule = useCallback(() => {
    clearTimeout(timerRef.current)
    if (mountedRef.current) setStatus('scheduled')
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void flush()
    }, delay)
  }, [delay, flush])

  return { schedule, flush, status, error }
}
