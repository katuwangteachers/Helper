import { useEffect, useMemo, useState } from 'react'
import { BALLOONS, HOLD_MS, balloonAt } from '../skins.js'

// Balloon pop: gold, silver and slate balloons bob; a pencil flies up from below, pops one and a paper slip rises with the name.
const COLORS = ['gold', 'silver', 'slate']
export default function Balloon({ winner, ms, onDone }) {
  const at = useMemo(() => balloonAt(), [winner])
  const [step, setStep] = useState(0) // 0 bobbing, 1 pencil flies, 2 popped
  useEffect(() => {
    const ts = [setTimeout(() => setStep(1), Math.round(ms * 0.45)), setTimeout(() => setStep(2), Math.round(ms * 0.75)), setTimeout(() => onDone(), ms + HOLD_MS)]
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`sk-balloons s${step}`}>
      {Array.from({ length: BALLOONS }, (_, i) => (
        <div key={i} className={`sk-bal ${COLORS[i % 3]}${i === at ? ' me' : ''}`} style={{ animationDelay: `${-i * 0.37}s` }}>
          <i className="sk-bal-body" /><i className="sk-bal-string" />
          {i === at && <i className="sk-pencil" />}
          {i === at && <div className="sk-bal-slip"><span>{winner}</span></div>}
        </div>
      ))}
    </div>
  )
}
