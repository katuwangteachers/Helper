import { useEffect, useState } from 'react'
import { HOLD_MS } from '../skins.js'

// Card flip: ruled index cards are shuffled, then the top one turns over. The back carries the K2 hands in gold.
export default function CardFlip({ winner, ms, onDone }) {
  const [flip, setFlip] = useState(false)
  useEffect(() => {
    const ts = [setTimeout(() => setFlip(true), Math.round(ms * 0.65)), setTimeout(() => onDone(), ms + HOLD_MS)]
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`sk-cards${flip ? ' flipped' : ''}`}>
      <i className="sk-under u1" /><i className="sk-under u2" />
      <div className="sk-card">
        <div className="sk-face sk-back">
          <svg viewBox="0 0 100 100" focusable="false" aria-hidden="true"><circle cx="50" cy="50" r="30" className="sk-ring" /><path d="M50 50V28M50 50l16 10" className="sk-hands" /></svg>
        </div>
        <div className="sk-face sk-front"><span>{winner}</span></div>
      </div>
    </div>
  )
}
