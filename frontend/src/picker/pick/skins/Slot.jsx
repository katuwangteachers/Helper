import { useEffect, useMemo, useState } from 'react'
import { HOLD_MS, REEL_ROWS, reelStrip } from '../skins.js'

// Slot machine: a slate cabinet with gold trim and three reels. They stop one after another on the same name.
// Marks on the cabinet: the K2 hands in a ring, the dial ticks, a pencil, a star.
const Marks = () => (
  <svg className="sk-marks" viewBox="0 0 120 24" focusable="false" aria-hidden="true">
    <circle cx="12" cy="12" r="9" className="sk-m-line" /><path d="M12 12V6M12 12l5 3" className="sk-m-gold" />
    <path d="M44 12h-8M52 12h-3M60 12h-3" className="sk-m-line" />
    <path d="M70 18l12-12 4 4-12 12-5 1z" className="sk-m-line" /><path d="M80 8l4 4" className="sk-m-gold" />
    <path d="M104 4l2.6 5.6 6 .7-4.4 4.1 1.2 6-5.4-3-5.4 3 1.2-6-4.4-4.1 6-.7z" className="sk-m-gold" />
  </svg>
)

export default function Slot({ items, winner, ms, onDone }) {
  const reels = useMemo(() => [0, 1, 2].map(() => reelStrip(items, winner, REEL_ROWS)), [items, winner])
  const [go, setGo] = useState(false)
  useEffect(() => {
    const a = setTimeout(() => setGo(true), 40)
    const b = setTimeout(() => onDone(), ms + HOLD_MS)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sk-slot">
      <Marks />
      <div className="sk-reels">
        {reels.map((strip, i) => (
          <div className="sk-reel" key={i}>
            <div className="sk-strip" style={{ transform: go ? `translateY(calc(var(--sk-cell) * ${-(REEL_ROWS - 3)}))` : 'none', transitionDuration: `${Math.round(ms * [0.7, 0.85, 1][i])}ms` }}>
              {strip.map((t, k) => <div className="sk-cell" key={k}>{t}</div>)}
            </div>
          </div>
        ))}
        <i className="sk-payline" />
      </div>
    </div>
  )
}
