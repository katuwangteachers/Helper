import { useEffect, useMemo, useState } from 'react'
import { HOLD_MS, cycleSchedule, hopPath, spotChips } from '../skins.js'

// Spotlight: item chips on the dark stage; a gold beam hops from chip to chip, slows down and stays on the winner.
export default function Spotlight({ items, winner, ms, onDone }) {
  const { chips, path } = useMemo(() => {
    const c = spotChips(items, winner, 12)
    return { chips: c.chips, path: hopPath(c.chips.length, c.at, 12) }
  }, [items, winner])
  const times = useMemo(() => cycleSchedule(ms, path.length), [ms, path.length])
  const [step, setStep] = useState(-1)
  useEffect(() => {
    const ts = [setTimeout(() => onDone(), ms + HOLD_MS)]
    times.forEach((t, i) => ts.push(setTimeout(() => setStep(i), t)))
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const lit = step < 0 ? -1 : path[step]
  const won = step === path.length - 1
  return (
    <div className="sk-spot">
      {chips.map((t, i) => <span key={i} className={`sk-spot-chip${lit === i ? ' lit' : ''}${won && lit === i ? ' won' : ''}`}>{t}</span>)}
    </div>
  )
}
