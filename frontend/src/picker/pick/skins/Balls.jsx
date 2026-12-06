import { useEffect, useMemo, useState } from 'react'
import { HOLD_MS, drumBalls } from '../skins.js'

// Lottery balls: a slate drum with gold trim; gold, silver and slate balls tumble (tick marks on them), then one rolls out into the tray and carries the name on a paper band.
const COLORS = ['gold', 'silver', 'slate']
export default function Balls({ winner, ms, onDone }) {
  const balls = useMemo(() => drumBalls(9), [])
  const [out, setOut] = useState(false)
  useEffect(() => {
    const ts = [setTimeout(() => setOut(true), Math.round(ms * 0.7)), setTimeout(() => onDone(), ms + HOLD_MS)]
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`sk-balls${out ? ' out' : ''}`}>
      <div className="sk-drum">
        {balls.map((b, i) => (
          <i key={i} className={`sk-ball-s ${COLORS[b.color]}`} style={{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: `${b.delay}s` }}>
            <svg viewBox="0 0 20 20" focusable="false" aria-hidden="true"><path d="M10 3v4M10 17v-4M3 10h4M17 10h-4" /></svg>
          </i>
        ))}
      </div>
      <div className="sk-tray">
        <div className="sk-bigball"><span>{winner}</span></div>
      </div>
    </div>
  )
}
