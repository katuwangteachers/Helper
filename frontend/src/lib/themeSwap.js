// transitions T1: switching light and dark. Chromium (the app window) reveals the new theme as a circle growing from the button;
// anything else (or "reduce motion") gets a short colour fade or an instant switch. No colours here, tokens stay in styles.css.
import { prefersReducedMotion } from './motion.js'

export const THEME_MS = 600
export const FADE_MS = 450
// Radius of the circle that just covers the window when it grows from (x, y).
export const circleRadius = (x, y, w, h) => Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
// Where the circle starts: the middle of the clicked button (a keyboard click has no pointer position), else the top right.
export const originOf = (e) => {
  try {
    const r = e?.currentTarget?.getBoundingClientRect?.()
    if (r && r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  } catch { /* use the default */ }
  return { x: window.innerWidth - 80, y: 40 }
}

// `apply` changes the React state (and saves); the data-theme attribute is set here first so the new look is ready for the snapshot.
// `flush` is React's flushSync (passed in by the caller, so this file needs no React): the new page must be drawn before the snapshot is taken.
export function swapTheme(next, apply, origin = originOf(), flush = (f) => f()) {
  const root = document.documentElement
  const set = () => { root.dataset.theme = next; apply() }
  if (prefersReducedMotion()) { set(); return }
  if (typeof document.startViewTransition === 'function') {
    try {
      const { x, y } = origin
      const r = circleRadius(x, y, window.innerWidth, window.innerHeight)
      const t = document.startViewTransition(() => { flush(set) })
      t.ready.then(() => root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: THEME_MS, easing: 'cubic-bezier(.22, .61, .36, 1)', pseudoElement: '::view-transition-new(root)' },
      )).catch(() => {})
      return
    } catch { /* fall through to the fade */ }
  }
  root.classList.add('theme-fade')
  set()
  setTimeout(() => root.classList.remove('theme-fade'), FADE_MS)
}
