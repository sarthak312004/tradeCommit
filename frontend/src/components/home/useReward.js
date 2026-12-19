import { useCallback, useRef, useState } from 'react'

/**
 * The reward for finishing a goal: a short confetti burst from where the goal was ticked, and a line in the Goals
 * card (see RewardToast). `fire` is stable, so it can be called from event handlers and effects alike.
 */
export function useReward() {
  const [burst, setBurst] = useState(null)
  const counter = useRef(0)
  const fire = useCallback((details) => {
    counter.current += 1
    setBurst({ id: counter.current, ...details })
  }, [])
  const clear = useCallback(() => setBurst(null), [])
  return { burst, fire, clear }
}
