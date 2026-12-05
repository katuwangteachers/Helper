// comply C8: keyboard rules for pop-ups, as small pure functions (tested in test/dialogFocus.test.js). The React hook that uses them is components/useDialogFocus.js.
// A pop-up must (1) take focus when it opens, (2) keep Tab and Shift+Tab inside itself, (3) give focus back to the button that opened it.

export const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]'

// Can this element be reached with Tab? Pure on the element's own fields, so a plain object works in tests.
export function isTabbable(el) {
  if (!el || el.disabled || el.hidden) return false
  if (typeof el.getAttribute === 'function' && el.getAttribute('tabindex') === '-1') return false
  if (el.type === 'hidden') return false
  if (typeof el.closest === 'function' && el.closest('[hidden], [inert], [aria-hidden="true"]')) return false
  if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false // display:none
  return true
}

export const tabbables = (root) => (root ? [...root.querySelectorAll(FOCUSABLE)].filter(isTabbable) : [])

// Where should Tab go? Returns the element to focus when focus would leave the pop-up (or is not inside it),
// null when nothing in the pop-up can take focus (keep focus where it is), undefined when the browser may move focus on its own.
export function nextTarget(items, active, shift) {
  if (!items.length) return null
  const i = items.indexOf(active)
  if (shift) return i <= 0 ? items[items.length - 1] : undefined
  return i === -1 || i === items.length - 1 ? items[0] : undefined
}
