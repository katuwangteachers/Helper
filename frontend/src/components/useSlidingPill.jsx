import { useLayoutEffect, useRef, useState } from 'react'

// brandtheme S4: a pill that slides under the active tab. Put `ref` on the tab bar (it needs position: relative)
// and render `pill` as its first child. The active tab is the one with aria-selected="true" (or class "on").
// Until the pill is measured, and with reduced motion, the active tab keeps its own gold background (see .has-pill in styles.css).
// `key` is whatever changes when the active tab changes. The first placement does not animate.
export default function useSlidingPill(key) {
  const ref = useRef(null)
  const [box, setBox] = useState(null)
  const [moves, setMoves] = useState(false)
  useLayoutEffect(() => {
    const bar = ref.current
    if (!bar) return undefined
    const measure = () => {
      const on = bar.querySelector('[aria-selected="true"], .on')
      setBox(on ? { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight } : null)
    }
    measure()
    let ro = null
    try { if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measure); ro.observe(bar) } } catch { /* ignore */ }
    const raf = requestAnimationFrame(() => setMoves(true))
    return () => { cancelAnimationFrame(raf); if (ro) ro.disconnect() }
  }, [key])
  const pill = box ? (
    <span className={`slide-pill${moves ? ' moves' : ''}`} aria-hidden="true"
          style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)` }} />
  ) : null
  return { ref, pill, className: box ? 'has-pill' : '' }
}
