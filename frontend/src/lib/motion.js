// brandtheme S5: small pure helpers for motion (no React, so they can be tested).
export const easeOutCubic = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3)
// The whole number shown while a counter rolls up: 0 at the start, exactly `target` at the end.
export const rollValue = (target, p) => {
  const n = Math.max(0, Math.round(Number(target) || 0))
  return p >= 1 ? n : Math.round(n * easeOutCubic(p))
}
// Delay in ms for the nth card of a group: 100ms steps, never longer than 6 steps.
export const staggerMs = (index, step = 100, cap = 6) => Math.min(Math.max(0, index), cap) * step
// sky S2: effects switched off (Settings, or Automatic) = <html data-effects="off"> (lib/effectsStore.js).
export const effectsOff = () => {
  try { return typeof document !== 'undefined' && document.documentElement?.dataset?.effects === 'off' } catch { return false }
}
export const osReducedMotion = () => {
  try { return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}
// "Motion should be reduced": the computer asks for it OR the person (or Automatic) turned effects off. Every motion hook asks this one question.
export const prefersReducedMotion = () => osReducedMotion() || effectsOff()
// The heartbeat path for a divider `w` px wide: flat line with one beat in the middle.
export const beatPath = (w, h = 28) => {
  const m = w / 2, y = h / 2
  return `M0 ${y}H${(m - 28).toFixed(1)}L${(m - 18).toFixed(1)} ${y}L${(m - 10).toFixed(1)} 3L${(m - 1).toFixed(1)} ${h - 3}L${(m + 8).toFixed(1)} ${y - 6}L${(m + 14).toFixed(1)} ${y}H${w}`
}
// The first n characters of a text (counts whole characters, so ’ and other non-ASCII marks are never cut in half).
export const typedSlice = (text, n) => Array.from(String(text ?? '')).slice(0, Math.max(0, n)).join('')
