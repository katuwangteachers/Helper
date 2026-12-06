// The way out of a skin (plan "skins", S1): the full window folds into the stage box on the page. Pure rules; useLeave.js does the DOM.
export const LEAVE_MS = 450
export const REDUCED_LEAVE_MS = 120

// How long the fold takes: 0.45 s scaled by the skin speed (k = 1 / speed, as the overlay's --k), 0.12 s with reduced motion.
export const leaveMs = (k = 1, reduced = false) => {
  if (reduced) return REDUCED_LEAVE_MS
  const f = Number(k) > 0 ? Number(k) : 1
  return Math.min(900, Math.max(250, Math.round(LEAVE_MS * f)))
}

// Phases of a skin: play, reveal, leave, done.
export const nextPhase = (p) => ({ play: 'reveal', reveal: 'leave', leave: 'done' }[p] || 'done')

const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)))

// The clip-path inset (px) that shows exactly the stage box inside a vw x vh window; null if the box is missing, empty or covers nothing.
export function foldInset(r, vw, vh) {
  if (!r || !(r.width > 0) || !(r.height > 0) || !(vw > 0) || !(vh > 0)) return null
  const left = clamp(r.left, vw); const top = clamp(r.top, vh)
  const right = clamp(vw - r.right, vw); const bottom = clamp(vh - r.bottom, vh)
  if (left + right >= vw || top + bottom >= vh) return null
  return { top, right, bottom, left }
}

// Move and scale that carry a box (from) onto another (to), centre to centre. The scale never grows (0.3 to 1).
export function flipDelta(from, to) {
  if (!from || !to || !(from.width > 0) || !(from.height > 0)) return { dx: 0, dy: 0, s: 1 }
  const dx = Math.round(to.left + to.width / 2 - (from.left + from.width / 2))
  const dy = Math.round(to.top + to.height / 2 - (from.top + from.height / 2))
  const s = Math.min(1, Math.max(0.3, Math.round(Math.min((to.width || from.width) / from.width, (to.height || from.height) / from.height) * 100) / 100))
  return { dx, dy, s }
}

// CSS variables for the fold, or null when the stage cannot be measured (then the overlay only fades).
export function leaveVars({ stage, plate, aim }, vw, vh) {
  const inset = foldInset(stage, vw, vh)
  if (!inset) return null
  const to = aim && aim.width > 0 ? aim : stage
  const d = flipDelta(plate, to)
  return { '--lt': `${inset.top}px`, '--lr': `${inset.right}px`, '--lb': `${inset.bottom}px`, '--ll': `${inset.left}px`, '--pdx': `${d.dx}px`, '--pdy': `${d.dy}px`, '--ps': String(d.s) }
}
