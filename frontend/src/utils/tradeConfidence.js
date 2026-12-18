const CONFIDENCE_MOODS = [
  { max: 12, emoji: '🎲', label: 'Feeling it out' },
  { max: 24, emoji: '🧐', label: 'Looking closely' },
  { max: 37, emoji: '🧠', label: 'Thinking clearly' },
  { max: 49, emoji: '⚖️', label: 'Weighing it up' },
  { max: 62, emoji: '⚡', label: 'Feeling positive' },
  { max: 74, emoji: '🔥', label: 'Confident' },
  { max: 87, emoji: '🚀', label: 'Strong conviction' },
  { max: 100, emoji: '💎', label: 'High conviction' }
]

export const normalizeConfidence = (value) => {
  if (value === '' || value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : null
}

export const confidenceLevelIndex = (value) => {
  const confidence = normalizeConfidence(value)
  return CONFIDENCE_MOODS.findIndex(({ max }) => max >= (confidence ?? 50))
}

export const confidenceMood = (value) => CONFIDENCE_MOODS[confidenceLevelIndex(value)] ?? CONFIDENCE_MOODS.at(-1)
