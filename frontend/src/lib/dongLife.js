// avatar A2: the pure rules behind Dong's everyday motion (no React, no database). Tested in test/dongLife.test.js.
// Dong is still unless everything says motion is fine. The CSS only animates under data-motion="on" (components/dong.css).
import { MOODS, cleanMood } from './dongMoods.js'

export const BLINK_MIN_MS = 3000
export const BLINK_MAX_MS = 7000
export const BLINK_MS = 140            // how long the eyes stay shut
export const EYE_RANGE = 2.5           // how far the pupils travel, in drawing units
export const EYE_FULL_PX = 200         // a pointer this far from the eyes (or farther) uses the full range

// level: useEffects().level, which is 'off' for Calm, Effects Off, Automatic on a slow computer, and reduced motion.
export const motionAllowed = ({ level, hidden, printing } = {}) => level === 'full' && !hidden && !printing

// What each mood does. marker: 'tick' (one step a second), 'fast' (the clock runs fast) or 'still'.
const MOVES = {
  hello: { wave: true, bob: true, follow: true, marker: 'tick' },
  point: { wave: false, bob: false, follow: true, marker: 'tick' },
  happy: { wave: false, bob: true, follow: false, marker: 'tick' },
  busy: { wave: false, bob: false, follow: false, marker: 'fast' },     // eyes stay on the sheet
  worry: { wave: false, bob: false, follow: true, marker: 'tick' },
  sleepy: { wave: false, bob: false, follow: false, marker: 'still' },
}
const STILL = { blink: false, wave: false, bob: false, follow: false, marker: 'still' }

// held: the caller placed the marker itself (markerDeg), so the clock must not move it.
export const motionFor = (mood, { allowed = false, held = false, fast = false } = {}) => {
  if (!allowed) return { ...STILL }
  const name = cleanMood(mood)
  const open = MOODS[name].eyes === 'open'
  const m = MOVES[name]
  return { ...m, blink: open, follow: m.follow && open, marker: held ? 'still' : fast && m.marker === 'tick' ? 'fast' : m.marker }
}

// avatar A8: one-time touches. Dong's own happy (a shine sweeps over the dial) and worry (the marker glows once) are shown once, when he gets that mood.
export const onceFor = (mood, allowed = false) => {
  const name = cleanMood(mood)
  return { shine: !!allowed && name === 'happy', pulse: !!allowed && name === 'worry' }
}

// avatar A8: when nobody touches the page while Dong's bubble is up. At 1 min he looks at his wrist (the hands spin for a moment),
// at 3 min he yawns (eyes close for a moment), at 5 min he dozes (eyes closed) until the pointer, keyboard or window wakes him.
export const IDLE_STEPS = [
  { at: 60000, name: 'wrist', ms: 2400 },
  { at: 180000, name: 'yawn', ms: 3000 },
  { at: 300000, name: 'doze', ms: Infinity },
]
export const idleAt = (ms) => {
  const t = Number(ms)
  if (!Number.isFinite(t) || t < 0) return 'awake'
  const hit = IDLE_STEPS.find((s) => t >= s.at && t < s.at + s.ms)
  return hit ? hit.name : 'awake'
}
// How long until the stage changes next, or null when it never will (dozing).
export const idleWait = (ms) => {
  const t = Math.max(0, Number(ms) || 0)
  const edges = IDLE_STEPS.flatMap((s) => [s.at, s.at + s.ms]).filter((e) => Number.isFinite(e) && e > t)
  return edges.length ? Math.min(...edges) - t : null
}
export const idleMood = (stage, mood) => (stage === 'yawn' || stage === 'doze' ? 'sleepy' : mood)

const hash = (n) => {
  let x = ((Math.floor(Number(n) || 0)) ^ 0x9e3779b9) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0
  return (x ^ (x >>> 16)) >>> 0
}
export const seedFrom = (text) => Array.from(String(text ?? '')).reduce((s, c) => (Math.imul(s, 31) + c.codePointAt(0)) >>> 0, 7)
// The wait before blink number n: random-looking, 3 to 7 seconds, and fixed by the seed so a test gets the same answer.
export const blinkDelayMs = (seed, n) => BLINK_MIN_MS + (hash(hash(seed) + n) % (BLINK_MAX_MS - BLINK_MIN_MS + 1))

// Where the pupils face for a pointer (dx, dy) screen px away from the eyes: toward it, never past EYE_RANGE.
export const eyeOffset = (dx, dy) => {
  const d = Math.hypot(dx, dy)
  if (!Number.isFinite(d) || d === 0) return [0, 0]
  const r = EYE_RANGE * Math.min(1, d / EYE_FULL_PX)
  return [Number(((dx / d) * r).toFixed(2)), Number(((dy / d) * r).toFixed(2))]
}
