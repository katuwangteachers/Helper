// avatar A3: the pure rules behind Dong's speech bubble (no React, no database). Tested in test/dongBubble.test.js.
export const MAX_LINES = 2
export const TAILS = ['down', 'right']                  // down: bubble above Dong. right: Dong stands to the right of the bubble.
export const cleanTail = (v) => (TAILS.includes(v) ? v : 'down')
export const cleanLines = (lines) => [lines].flat().filter((l) => typeof l === 'string' && l.trim()).slice(0, MAX_LINES)

const usable = (b) => !!(b && b.label && typeof b.onClick === 'function')
// Up to two buttons, both with words. A bubble that asks for something always shows a way out: no second button means "Later".
export const bubbleButtons = (primary, secondary, onClose, later) => {
  const first = usable(primary) ? primary : null
  const second = usable(secondary) ? secondary : null
  const out = []
  if (first) out.push({ ...first, kind: 'primary' })
  if (second) out.push({ ...second, kind: 'secondary' })
  else if (first && typeof onClose === 'function') out.push({ label: later, onClick: onClose, kind: 'secondary' })
  return out
}

// Esc closes the bubble only when it is not already meant for something else: a pop-up, or a box being typed in.
export const escCloses = (e, dialogOpen) => {
  if (!e || e.key !== 'Escape' || e.defaultPrevented || e.isComposing || dialogOpen) return false
  const el = e.target
  return !(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '')))
}
