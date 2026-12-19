import { useEffect } from 'react'

/** Calls `onClose` on a press outside `ref` or on Escape, while `open`. Used by the Home page's floating panels. */
export function useDismiss(ref, open, onClose) {
  useEffect(() => {
    if (!open) return undefined
    const onPress = (event) => {
      if (ref.current && !ref.current.contains(event.target)) onClose()
    }
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('mousedown', onPress)
    document.addEventListener('touchstart', onPress, { passive: true })
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPress)
      document.removeEventListener('touchstart', onPress)
      document.removeEventListener('keydown', onKey)
    }
  }, [ref, open, onClose])
}
