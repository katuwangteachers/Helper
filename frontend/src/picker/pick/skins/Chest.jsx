import { useEffect, useMemo, useState } from 'react'
import { CHESTS, HOLD_MS, chestChoice } from '../skins.js'

// Treasure chest: three slate chests, the lock is the gold ring. They shake one after another, then one opens and a paper slip rises with the name.
export default function Chest({ winner, ms, onDone }) {
  const pick = useMemo(() => chestChoice(), [winner])
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const ts = [setTimeout(() => setOpen(true), Math.round(ms * 0.65)), setTimeout(() => onDone(), ms + HOLD_MS)]
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`sk-chests${open ? ' open' : ''}`}>
      {Array.from({ length: CHESTS }, (_, i) => (
        <div key={i} className={`sk-chest${open && i === pick ? ' me' : ''}`} style={{ animationDelay: `${i * 0.12}s` }}>
          <div className="sk-chest-slip"><span>{open && i === pick ? winner : ''}</span></div>
          <i className="sk-chest-lid" />
          <i className="sk-chest-body" />
          <i className="sk-chest-lock" />
        </div>
      ))}
    </div>
  )
}
