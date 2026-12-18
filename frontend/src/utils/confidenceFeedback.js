import { confidenceLevelIndex } from './tradeConfidence.js'

const HAPTIC_DURATION_MS = 8
let audioContext

const getAudioContext = () => {
  const AudioContextConstructor = window.AudioContext ?? window.webkitAudioContext
  if (!AudioContextConstructor) return null
  audioContext ??= new AudioContextConstructor()
  return audioContext
}

export const confidenceSoundBucket = (value) => {
  if (!Number.isInteger(value) || value < 0 || value > 100) return null
  return confidenceLevelIndex(value)
}

export const confidenceCueForTransition = (previousValue, nextValue) => {
  if (previousValue === nextValue) return null
  const previousBucket = confidenceSoundBucket(previousValue)
  const nextBucket = confidenceSoundBucket(nextValue)
  if (previousBucket === null || nextBucket === null) return null
  return previousBucket === nextBucket ? null : nextBucket
}

export const isValidConfidenceCue = (cue) => Number.isInteger(cue) && cue >= 0 && cue <= 7

const startVoice = (context, { frequency, endFrequency, type = 'sine', filterType, filterFrequency, filterEndFrequency, peak, duration }) => {
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  if (filterType) {
    const filter = context.createBiquadFilter()
    filter.type = filterType
    filter.frequency.setValueAtTime(filterFrequency, context.currentTime)
    if (filterEndFrequency) filter.frequency.exponentialRampToValueAtTime(filterEndFrequency, context.currentTime + duration)
    if (filterType === 'bandpass') filter.Q.setValueAtTime(0.9, context.currentTime)
    oscillator.connect(filter)
    filter.connect(gain)
  } else {
    oscillator.connect(gain)
  }
  gain.connect(context.destination)

  const startAt = context.currentTime
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, startAt)
  if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, startAt + duration)
  gain.gain.setValueAtTime(0.0001, startAt)
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)
  oscillator.start(startAt)
  oscillator.stop(startAt + duration)
}

const playCue = (context, cue) => {
  if (cue === 0) {
    startVoice(context, {
      frequency: 110,
      endFrequency: 65,
      filterType: 'lowpass',
      filterFrequency: 180,
      peak: 0.025,
      duration: 0.08,
    })
    return
  }

  if (cue === 1) {
    startVoice(context, { frequency: 420, type: 'triangle', peak: 0.03, duration: 0.025 })
    return
  }

  if (cue === 2) {
    startVoice(context, { frequency: 640, peak: 0.022, duration: 0.028 })
    return
  }

  if (cue === 3) {
    startVoice(context, { frequency: 520, peak: 0.025, duration: 0.03 })
    return
  }

  if (cue === 4) {
    startVoice(context, {
      frequency: 780,
      endFrequency: 1100,
      filterType: 'bandpass',
      filterFrequency: 780,
      filterEndFrequency: 1100,
      peak: 0.028,
      duration: 0.045,
    })
    return
  }

  if (cue === 5) {
    startVoice(context, {
      frequency: 980,
      endFrequency: 1380,
      type: 'triangle',
      filterType: 'bandpass',
      filterFrequency: 980,
      filterEndFrequency: 1380,
      peak: 0.024,
      duration: 0.04,
    })
    return
  }

  if (cue === 6) {
    startVoice(context, {
      frequency: 620,
      endFrequency: 1240,
      filterType: 'bandpass',
      filterFrequency: 620,
      filterEndFrequency: 1240,
      peak: 0.02,
      duration: 0.055,
    })
    return
  }

  if (cue === 7) {
    startVoice(context, { frequency: 1320, peak: 0.012, duration: 0.12 })
    startVoice(context, { frequency: 1980, peak: 0.012, duration: 0.12 })
  }
}

export const playConfidenceCue = (cue) => {
  if (!isValidConfidenceCue(cue) || typeof window === 'undefined') return

  try {
    const context = getAudioContext()
    if (!context) return
    const play = () => playCue(context, cue)
    if (context.state === 'suspended') {
      void context.resume().then(play, () => {})
    } else {
      play()
    }
  } catch {
    audioContext = undefined
  }
}

export const primeConfidenceAudio = () => {
  if (typeof window === 'undefined') return
  try {
    const context = getAudioContext()
    if (context?.state === 'suspended') void context.resume().then(() => {}, () => {})
  } catch {
    audioContext = undefined
  }
}

export const vibrateConfidenceTick = () => {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(HAPTIC_DURATION_MS)
  } catch {
    return
  }
}
