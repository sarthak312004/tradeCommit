import { useEffect, useRef, useState } from 'react'
import { confidenceMood, normalizeConfidence } from '../../../utils/tradeConfidence'
import { confidenceCueForTransition, playConfidenceCue, primeConfidenceAudio, vibrateConfidenceTick } from '../../../utils/confidenceFeedback'

const SOUND_PREFERENCE_KEY = 'tradecommit:confidence-sounds-enabled'
const readSoundPreference = () => {
  try {
    return window.localStorage.getItem(SOUND_PREFERENCE_KEY) === 'true'
  } catch {
    return false
  }
}

function ConfidenceMeter({ value, onChange }) {
  const [position, setPosition] = useState(() => normalizeConfidence(value) ?? 50)
  const [hasRated, setHasRated] = useState(() => normalizeConfidence(value) !== null)
  const [soundEnabled, setSoundEnabled] = useState(readSoundPreference)
  const positionRef = useRef(position)
  const changedRef = useRef(false)
  const onChangeRef = useRef(onChange)
  const confidence = hasRated ? position : null
  const mood = confidenceMood(position)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    const finishPointerChange = () => {
      if (!changedRef.current) return
      changedRef.current = false
      onChangeRef.current(positionRef.current)
    }
    window.addEventListener('pointerup', finishPointerChange)
    window.addEventListener('pointercancel', finishPointerChange)
    return () => {
      window.removeEventListener('pointerup', finishPointerChange)
      window.removeEventListener('pointercancel', finishPointerChange)
    }
  }, [])

  const commit = () => {
    if (!changedRef.current) return
    changedRef.current = false
    onChange(positionRef.current)
  }

  const updatePosition = (event) => {
    const nextPosition = Number(event.currentTarget.value)
    if (!Number.isInteger(nextPosition) || nextPosition < 0 || nextPosition > 100) return
    const cue = confidenceCueForTransition(positionRef.current, nextPosition)
    if (cue !== null) {
      vibrateConfidenceTick()
      if (soundEnabled) playConfidenceCue(cue)
    }
    positionRef.current = nextPosition
    changedRef.current = true
    setPosition(nextPosition)
    setHasRated(true)
  }

  const toggleSound = () => {
    const nextSoundEnabled = !soundEnabled
    setSoundEnabled(nextSoundEnabled)
    if (nextSoundEnabled) primeConfidenceAudio()
    try {
      window.localStorage.setItem(SOUND_PREFERENCE_KEY, String(nextSoundEnabled))
    } catch {
      return
    }
  }

  return (
    <>
      <style>{`
        @keyframes trade-confidence-pop {
          0% { transform: scale(.75); }
          70% { transform: scale(1.18); }
          100% { transform: scale(1); }
        }
        .trade-confidence-pop { animation: trade-confidence-pop 180ms ease-out; }
        @media (prefers-reduced-motion: reduce) {
          .trade-confidence-pop { animation: none; }
        }
      `}</style>
      <section
        role="group"
        aria-labelledby="trade-confidence-label"
        className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.025]"
      >
        <div className="flex items-center justify-between gap-2">
          <p id="trade-confidence-label" className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">Confidence</p>
          <div className="flex items-center gap-2">
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {confidence === null ? 'Optional' : `${mood.label} · ${confidence}%`}
            </p>
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Mute confidence sounds' : 'Enable confidence sounds'}
              aria-pressed={soundEnabled}
              title={soundEnabled ? 'Mute confidence sounds' : 'Enable confidence sounds'}
              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                <path d="M11 5 6 9H3v6h3l5 4V5Z" />
                {soundEnabled
                  ? <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18 6a9 9 0 0 1 0 12" /></>
                  : <path d="m16 9 5 6m0-6-5 6" />}
              </svg>
            </button>
          </div>
        </div>

        <div className="relative mt-1.5 pt-6">
          <div
            aria-hidden="true"
            className="absolute top-0 -translate-x-1/2 rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 shadow-sm dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200"
            style={{ left: `clamp(28px, ${position}%, calc(100% - 28px))` }}
          >
            <span key={mood.emoji} className="trade-confidence-pop mr-1 inline-block" aria-hidden="true">{mood.emoji}</span>
            {confidence === null ? 'Rate' : `${confidence}%`}
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            value={position}
            onChange={updatePosition}
            onPointerDown={() => {
              if (soundEnabled) primeConfidenceAudio()
              if (!hasRated) {
                changedRef.current = true
                setHasRated(true)
              }
            }}
            onKeyDown={(event) => {
              if (soundEnabled && ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'End', 'Home', 'PageDown', 'PageUp'].includes(event.key)) {
                primeConfidenceAudio()
              }
            }}
            onPointerUp={commit}
            onPointerCancel={commit}
            onKeyUp={commit}
            onBlur={commit}
            aria-label="Trade confidence"
            aria-valuetext={confidence === null ? 'Not rated' : `${mood.label}, ${confidence}%`}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-gradient-to-r from-zinc-300 via-sky-300 to-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 dark:from-zinc-600 dark:via-sky-500 dark:to-emerald-500 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-sky-600 [&::-moz-range-thumb]:shadow-sm [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-sky-600 [&::-webkit-slider-thumb]:shadow-sm"
          />
        </div>
        <div className="mt-0.5 flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
          <span>Less confident</span>
          <span>Very confident</span>
        </div>
      </section>
    </>
  )
}

export default ConfidenceMeter
