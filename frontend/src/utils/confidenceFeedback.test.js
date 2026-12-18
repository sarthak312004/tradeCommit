import assert from 'node:assert/strict'
import test from 'node:test'
import { confidenceCueForTransition, isValidConfidenceCue, playConfidenceCue } from './confidenceFeedback.js'

test('confidence cues fire once when entering each emoji tier', () => {
  assert.equal(confidenceCueForTransition(0, 12), null)
  assert.equal(confidenceCueForTransition(13, 12), 0)
  assert.equal(confidenceCueForTransition(12, 13), 1)
  assert.equal(confidenceCueForTransition(20, 24), null)
  assert.equal(confidenceCueForTransition(24, 25), 2)
  assert.equal(confidenceCueForTransition(37, 38), 3)
  assert.equal(confidenceCueForTransition(49, 50), 4)
  assert.equal(confidenceCueForTransition(62, 63), 5)
  assert.equal(confidenceCueForTransition(74, 75), 6)
  assert.equal(confidenceCueForTransition(87, 88), 7)
  assert.equal(confidenceCueForTransition(70, 73), null)
  assert.equal(confidenceCueForTransition(0, 100), 7)
  assert.equal(confidenceCueForTransition(-1, 21), null)
})

test('confidence cue indices are limited to the eight emoji tiers', () => {
  assert.equal(isValidConfidenceCue(0), true)
  assert.equal(isValidConfidenceCue(7), true)
  assert.equal(isValidConfidenceCue(8), false)
  assert.equal(isValidConfidenceCue(2.5), false)
})

test('Web Audio cues use the specified frequencies, filters, and durations', () => {
  const originalWindow = globalThis.window
  const contexts = []
  class AudioParamMock {
    events = []
    setValueAtTime(value, time) { this.events.push({ type: 'set', value, time }) }
    exponentialRampToValueAtTime(value, time) { this.events.push({ type: 'ramp', value, time }) }
  }
  class AudioNodeMock {
    frequency = new AudioParamMock()
    gain = new AudioParamMock()
    Q = new AudioParamMock()
    connect(destination) { this.destination = destination }
    start(time) { this.startedAt = time }
    stop(time) { this.stoppedAt = time }
  }
  class AudioContextMock {
    currentTime = 1
    state = 'running'
    destination = {}
    oscillators = []
    gains = []
    filters = []
    createOscillator() {
      const oscillator = new AudioNodeMock()
      this.oscillators.push(oscillator)
      return oscillator
    }
    createGain() {
      const gain = new AudioNodeMock()
      this.gains.push(gain)
      return gain
    }
    createBiquadFilter() {
      const filter = new AudioNodeMock()
      this.filters.push(filter)
      return filter
    }
    constructor() { contexts.push(this) }
  }

  try {
    globalThis.window = { AudioContext: AudioContextMock }
    for (let cue = 0; cue <= 7; cue += 1) playConfidenceCue(cue)

    const [context] = contexts
    assert.deepEqual(context.oscillators.map(({ frequency }) => frequency.events[0].value), [110, 420, 640, 520, 780, 980, 620, 1320, 1980])
    const durations = context.oscillators.map(({ stoppedAt, startedAt }) => stoppedAt - startedAt)
    const expectedDurations = [0.08, 0.025, 0.028, 0.03, 0.045, 0.04, 0.055, 0.12, 0.12]
    durations.forEach((duration, index) => {
      assert.ok(Math.abs(duration - expectedDurations[index]) < 0.000001)
    })
    assert.deepEqual(context.gains.map(({ gain }) => gain.events[1].value), [0.025, 0.03, 0.022, 0.025, 0.028, 0.024, 0.02, 0.012, 0.012])
    assert.deepEqual(context.oscillators.map(({ type }) => type), ['sine', 'triangle', 'sine', 'sine', 'sine', 'triangle', 'sine', 'sine', 'sine'])
    assert.equal(context.oscillators[0].frequency.events[1].value, 65)
    assert.equal(context.oscillators[4].frequency.events[1].value, 1100)
    assert.equal(context.oscillators[5].frequency.events[1].value, 1380)
    assert.equal(context.oscillators[6].frequency.events[1].value, 1240)
    assert.equal(context.filters[0].type, 'lowpass')
    assert.equal(context.filters[0].frequency.events[0].value, 180)
    assert.deepEqual(context.filters.slice(1).map(({ type }) => type), ['bandpass', 'bandpass', 'bandpass'])
    assert.deepEqual(context.filters.slice(1).map(({ frequency }) => frequency.events.map(({ value }) => value)), [
      [780, 1100],
      [980, 1380],
      [620, 1240],
    ])
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})
