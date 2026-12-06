import { useEffect, useState } from 'react'
import { HOLD_MS } from '../skins.js'

// Gacha capsule: the capsule is the emblem's two halves, gold and silver. It shakes, then the top half pops off and the paper slip rises with the name.
export default function Gacha({ winner, ms, onDone }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const ts = [setTimeout(() => setOpen(true), Math.round(ms * 0.65)), setTimeout(() => onDone(), ms + HOLD_MS)]
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`sk-gacha${open ? ' open' : ''}`}>
      <div className="sk-capsule">
        <i className="sk-cap-bottom" />
        <div className="sk-slip"><span>{winner}</span></div>
        <i className="sk-cap-top" />
      </div>
    </div>
  )
}
