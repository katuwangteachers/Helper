// lively L4: the pure rules behind the sign-in motion (no React, no database). Tested in test/authMotion.test.js.
import { prefersReducedMotion } from './motion.js'

export const CALM_KEY = 'katuwang.calm'
export const UNLOCK_MS = 650        // the short "unlock" before the app shows
export const SETTLE_MS = 60000      // form focused this long: the scene settles
export const FLIGHT_MS = 16000      // one bird crossing
export const BIRD_MIN_S = 40
export const BIRD_MAX_S = 90

export const cleanCalm = (v) => v === '1' || v === true
export const readCalm = () => { try { return cleanCalm(globalThis.localStorage?.getItem(CALM_KEY)) } catch { return false } }
export const writeCalm = (on) => { try { globalThis.localStorage?.setItem(CALM_KEY, on ? '1' : '0') } catch { /* private mode: lasts until reload */ } }
// Calm is on when the person chose it OR the computer asks for less motion.
export const calmOn = (chosen, reduced) => cleanCalm(chosen) || !!reduced
export const isCalmNow = () => prefersReducedMotion() // sky S2: includes the Effects setting (katuwang.effects); readCalm is kept for the old key

export const minuteSeed = (ms) => Math.floor((Number(ms) || 0) / 60000)
const hash = (n) => {
  let x = ((Math.floor(Number(n) || 0)) ^ 0x9e3779b9) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0
  return (x ^ (x >>> 16)) >>> 0
}
// The next bird: random-looking but fixed by the seed (the minute), so a test always gets the same answer.
// delaySec 40 to 90, lane 0 to 3 (which height it crosses at).
export const birdPlan = (seed) => {
  const h = hash(seed)
  return { delaySec: BIRD_MIN_S + (h % (BIRD_MAX_S - BIRD_MIN_S + 1)), lane: (h >>> 8) % 4 }
}

// How much of the "too many tries" wait is left, 0 to 1 (the ring empties as the wait runs out).
export const ringFraction = (left, total) => {
  const t = Number(total) || 0
  if (t <= 0) return 0
  return Math.min(1, Math.max(0, (Number(left) || 0) / t))
}
