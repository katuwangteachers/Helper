// picker S11: full screen presenting, the pure rules (no React, no DOM). Plan section 4.3.
// Key F toggles, Esc leaves (a pop-up or panel that is open takes the Esc first), the top bar and the key strip
// fade after 3 s without touch, and never fade under Calm / Effects Off / reduced motion.

export const BAR_IDLE_MS = 3000

const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''))
const plain = (e) => !e.ctrlKey && !e.altKey && !e.metaKey && !e.defaultPrevented && !e.isComposing && !e.repeat

// F: no modifiers, not typing in a field, no pop-up open.
export function fullKeyOk(e, modalOpen = false) {
  if (!e || (e.key !== 'f' && e.key !== 'F') || modalOpen || !plain(e)) return false
  return !typing(e.target)
}

// Esc leaves full screen, but only when nothing else on top wants it (a pop-up or panel closes first).
export function escLeaves(e, { full = false, modalOpen = false } = {}) {
  return !!e && e.key === 'Escape' && full && !modalOpen && !e.defaultPrevented
}

// Does the bar fade at all? Only with full effects and no reduced-motion request.
export const barFades = ({ level = 'full', reduced = false } = {}) => level === 'full' && !reduced

// Is the bar on screen? It stays while it cannot fade, while someone is using it (focus inside) and until the idle time has passed.
export const barShown = ({ fades = true, idle = false, focusWithin = false } = {}) => !fades || !idle || !!focusWithin

// The key strip comes from the key table (keys/keys.js: hintsFor).

// Every English text the full-screen chrome shows, so the Filipino test can check them.
export const PRESENT_TEXTS = ['Full screen', 'Exit full screen']
