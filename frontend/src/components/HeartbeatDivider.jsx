import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { beatPath, prefersReducedMotion } from '../lib/motion.js'

// brandtheme S5: a thin gold heartbeat line between the dark hero and the light content. It draws once, the first time it is seen.
// Without motion (or before it is armed) the finished line is simply there.
export default function HeartbeatDivider() {
  const ref = useRef(null)
  const [w, setW] = useState(600)
  const [phase, setPhase] = useState('') // '' = finished line, 'hb-arm' = hidden, waiting, 'hb-go' = drawing
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => setW(Math.max(200, Math.round(el.clientWidth)))
    measure()
    let ro = null
    try { if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measure); ro.observe(el) } } catch { /* ignore */ }
    return () => { if (ro) ro.disconnect() }
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return undefined
    setPhase('hb-arm')
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setPhase('hb-go'); io.disconnect() } }, { threshold: 0.5 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const d = beatPath(w)
  return (
    <div className="hb-divider" ref={ref} aria-hidden="true">
      <svg width={w} height="28" viewBox={`0 0 ${w} 28`}>
        <defs>
          <linearGradient id="hbg" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#D4AF37" stopOpacity="0" /><stop offset=".35" stopColor="#D4AF37" stopOpacity=".9" />
            <stop offset=".65" stopColor="#F1D77A" stopOpacity=".9" /><stop offset="1" stopColor="#D4AF37" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className={`hb-line ${phase}`} d={d} fill="none" stroke="url(#hbg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength="100" strokeDasharray="100" />
      </svg>
    </div>
  )
}
