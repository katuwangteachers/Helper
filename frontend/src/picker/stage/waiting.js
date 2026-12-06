// picker S8: the waiting stage (pure; no React, no DOM). Same input = same layout, so tests are repeatable.
export const MAX_SPARKS = 14
export const IDLE_MS = 60000
export const GROUP_SHOWN_MAX = 8
export const DEFAULT_GROUP_SIZE = 4

// Small seeded random numbers (mulberry32).
export function rng(seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function hashSeed(parts) {
  let h = 2166136261
  for (const ch of String(parts.join('\u0001'))) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) }
  return h >>> 0
}
const r1 = (x) => Math.round(x * 10) / 10

// 12 ticks of the dial; the longer ones at 12, 3, 6 and 9 (like Dong's emblem). Angles in degrees from the top.
export const dialTicks = () => Array.from({ length: 12 }, (_, i) => ({ deg: i * 30, long: i % 3 === 0 }))

// Gold sparks rising: x in percent, duration and delay in seconds, size in px.
export function sparks(seed, n = MAX_SPARKS) {
  const r = rng(seed ^ 0x51ed)
  return Array.from({ length: Math.min(n, MAX_SPARKS) }, () => ({ x: r1(4 + r() * 92), dur: r1(7 + r() * 8), delay: r1(-r() * 14), size: r1(2 + r() * 3) }))
}

// Empty dotted group cards for Make groups, following the group size (or number) once S16 gives one.
export function groupOutlines(total, { size = DEFAULT_GROUP_SIZE, count = 0 } = {}) {
  const n = count > 0 ? count : Math.ceil(total / Math.max(1, size))
  return Math.max(0, Math.min(GROUP_SHOWN_MAX, n))
}

// What the stage is waiting for. 'empty' = no items at all, 'short' = not enough switched on, 'ready'.
export function stageState({ mode, total, on }) {
  if (!total) return 'empty'
  if (mode === 'groups' ? on < 2 : on < 1) return 'short'
  return 'ready'
}
export const stageMessage = (state, mode) => state === 'empty' ? 'This list is empty. Press Edit list to add items.'
  : state === 'short' ? (mode === 'groups' ? 'Switch at least 2 items on to make groups.' : 'Switch at least 1 item on to pick.') : ''

// Is the stage still? Calm or effects off, reduced motion, hidden window, or no touch for a minute.
export const isStill = ({ effects = 'full', reduced = false, hidden = false, idleMs = 0 }) => effects !== 'full' || reduced || hidden || idleMs >= IDLE_MS
