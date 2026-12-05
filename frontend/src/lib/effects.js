// sky S1: the pure rules behind the Effects setting (Automatic / Always on / Off). No React, no database. Tested in test/effects.test.js.
// Automatic reads the computer's specs and turns effects off when they say "slow" or "less motion". Missing values are skipped, never guessed.
import { CALM_KEY } from './calm.js'

export const EFFECTS_KEY = 'katuwang.effects'
export const PROBE_KEY = 'katuwang.effects.probe'
export const CHOICES = ['auto', 'on', 'off']
export const LOW_MEMORY_GB = 2      // deviceMemory at or under this = low
export const FEW_CORES = 2          // hardwareConcurrency at or under this = few
export const PROBE_FRAMES = 30      // frames measured by the speed check
export const PROBE_MAX_MS = 1500    // the speed check gives up after this
export const SLOW_FRAME_MS = 30     // average frame longer than this (under about 33 fps) = slow screen

export const cleanChoice = (v) => (CHOICES.includes(v) ? v : 'auto')

const store = (s) => s ?? globalThis.localStorage

// The saved choice. The old sign-in Calm switch (katuwang.calm = 1) counts as Off, once, until a new choice is saved.
export const readChoice = (storage) => {
  try {
    const s = store(storage)
    const v = s?.getItem(EFFECTS_KEY)
    if (CHOICES.includes(v)) return v
    return s?.getItem(CALM_KEY) === '1' ? 'off' : 'auto'
  } catch { return 'auto' }
}
export const writeChoice = (choice, storage) => {
  try { store(storage)?.setItem(EFFECTS_KEY, cleanChoice(choice)) } catch { /* private mode: lasts until reload */ }
}

// specs: { reduced, saveData, memory, cores, slow }, each true/false/number or undefined when the browser does not say.
// Returns { level: 'full' | 'off', reason } where reason is why Automatic chose Off ('' when full).
export const effectsLevel = (specs = {}) => {
  const { reduced, saveData, memory, cores, slow } = specs
  if (reduced) return { level: 'off', reason: 'reduce-motion' }
  if (saveData) return { level: 'off', reason: 'data-saver' }
  if (Number.isFinite(memory) && memory > 0 && memory <= LOW_MEMORY_GB) return { level: 'off', reason: 'low-memory' }
  if (Number.isFinite(cores) && cores > 0 && cores <= FEW_CORES) return { level: 'off', reason: 'few-cores' }
  if (slow === true) return { level: 'off', reason: 'slow-screen' }
  return { level: 'full', reason: '' }
}

// What the person chose, joined with the specs. "on" still yields to nothing; "off" always wins; "auto" asks effectsLevel.
// The computer's "reduce motion" is honoured even under "on" (the css media rules stop motion anyway), so it is reported here too.
export const resolveEffects = (choice, specs = {}) => {
  const c = cleanChoice(choice)
  if (c === 'off') return { level: 'off', reason: 'chosen', choice: c }
  if (c === 'on') return specs.reduced ? { level: 'off', reason: 'reduce-motion', choice: c } : { level: 'full', reason: '', choice: c }
  return { ...effectsLevel(specs), choice: c }
}

// Specs from a browser-like object (injectable for tests). `slow` comes from the cached speed check, if any.
export const readSpecs = (win = globalThis.window, nav = globalThis.navigator, probe) => {
  let reduced
  try { reduced = !!win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { reduced = false }
  return {
    reduced,
    saveData: !!nav?.connection?.saveData,
    memory: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    cores: typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    slow: probe && typeof probe.slow === 'boolean' ? probe.slow : undefined,
  }
}

// The speed check runs only when Automatic is chosen, no other spec already decided, and there is no saved result.
export const needsProbe = (choice, specs, cached) => cleanChoice(choice) === 'auto' && effectsLevel({ ...specs, slow: undefined }).level === 'full' && !(cached && typeof cached.slow === 'boolean')

export const isSlow = (avgMs) => Number.isFinite(avgMs) && avgMs > SLOW_FRAME_MS

// Average frame time in ms over `frames` frames (or until `maxMs`). raf(cb) and now() are injected so a test needs no browser.
export const frameProbe = (raf, now, frames = PROBE_FRAMES, maxMs = PROBE_MAX_MS) => new Promise((resolve) => {
  const start = now()
  let last = start
  let n = 0
  let total = 0
  const step = () => {
    const t = now()
    if (n > 0) total += t - last // the first frame only sets the clock
    last = t
    n += 1
    if (n > frames || t - start >= maxMs) { resolve(n > 1 ? total / (n - 1) : NaN); return }
    raf(step)
  }
  raf(step)
})

export const readProbe = (storage) => {
  try { const v = JSON.parse(store(storage)?.getItem(PROBE_KEY) ?? 'null'); return v && typeof v.slow === 'boolean' ? v : null } catch { return null }
}
export const writeProbe = (avgMs, storage) => {
  const v = { slow: isSlow(avgMs), ms: Number.isFinite(avgMs) ? Math.round(avgMs) : null }
  try { store(storage)?.setItem(PROBE_KEY, JSON.stringify(v)) } catch { /* the check just runs again next time */ }
  return v
}
export const clearProbe = (storage) => { try { store(storage)?.removeItem(PROBE_KEY) } catch { /* nothing to clear */ } }
