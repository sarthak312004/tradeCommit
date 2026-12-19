import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { reducedMotion as prefersReducedMotion } from './ui'

const COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#a1a1aa']

/** Full-screen canvas that draws one burst of paper and then removes itself. Nothing is drawn with reduced motion. */
export function Confetti({ x, y }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!context || prefersReducedMotion()) return undefined
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = width * ratio
    canvas.height = height * ratio
    context.scale(ratio, ratio)

    const pieces = Array.from({ length: 72 }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15
      const speed = 5 + Math.random() * 7
      return {
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 5,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.4,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        round: Math.random() < 0.4
      }
    })
    const life = 1400
    const started = performance.now()
    let frame = 0

    const draw = (now) => {
      const age = now - started
      context.clearRect(0, 0, width, height)
      for (const piece of pieces) {
        piece.vy += 0.28
        piece.vx *= 0.985
        piece.x += piece.vx
        piece.y += piece.vy
        piece.angle += piece.spin
        context.save()
        context.globalAlpha = Math.max(0, 1 - age / life)
        context.translate(piece.x, piece.y)
        context.rotate(piece.angle)
        context.fillStyle = piece.color
        if (piece.round) {
          context.beginPath()
          context.arc(0, 0, piece.size / 2, 0, Math.PI * 2)
          context.fill()
        } else {
          context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2)
        }
        context.restore()
      }
      if (age < life) frame = window.requestAnimationFrame(draw)
      else context.clearRect(0, 0, width, height)
    }
    frame = window.requestAnimationFrame(draw)
    return () => window.cancelAnimationFrame(frame)
  }, [x, y])

  return createPortal(<canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[70] h-full w-full" />, document.body)
}

function Star({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9L12 2.6Z" />
    </svg>
  )
}
export { Star }

/** The line that appears in the Goals card for a few seconds after a goal is finished. */
export function RewardToast({ burst, stars, onDone }) {
  const starRef = useRef(null)
  const id = burst?.id

  useEffect(() => {
    if (id === undefined) return undefined
    if (!prefersReducedMotion()) {
      starRef.current?.animate(
        [{ transform: 'scale(0.4) rotate(-40deg)', opacity: 0 }, { transform: 'scale(1.25) rotate(8deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(0)', opacity: 1 }],
        { duration: 520, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' }
      )
    }
    const timer = window.setTimeout(onDone, 4500)
    return () => window.clearTimeout(timer)
  }, [id, onDone])

  if (!burst) return null
  return (
    <div role="status" aria-live="polite" className="mt-3 flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5">
      <span ref={starRef} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400/90 text-amber-950">
        <Star className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-50">{burst.title ? `${burst.title} · done` : 'Goal done'}</p>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">{burst.message}{stars > 0 ? ` · ${stars} ${stars === 1 ? 'star' : 'stars'} earned` : ''}</p>
      </div>
      <button type="button" aria-label="Dismiss" onClick={onDone} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="h-3.5 w-3.5"><path d="m5 5 10 10M15 5 5 15" /></svg>
      </button>
    </div>
  )
}
