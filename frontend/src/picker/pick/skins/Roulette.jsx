import { useEffect, useMemo, useState } from 'react'
import { dialTicks } from '../../stage/waiting.js'
import { HOLD_MS, ballDegrees, cycleSchedule } from '../skins.js'

// Classic roulette: Dong's dial (12 ticks); the gold marker dot is the ball. It runs round and slows, the names in the middle slow with it.
export default function Roulette({ items, winner, ms, onDone }) {
  const ticks = useMemo(dialTicks, [])
  const deg = useMemo(() => ballDegrees(), [])
  const times = useMemo(() => cycleSchedule(ms), [ms])
  const names = useMemo(() => { const pool = items.length ? items : [winner]; return times.map((_, k) => (k === times.length - 1 ? winner : pool[Math.floor(Math.random() * pool.length)])) }, [items, winner, times])
  const [go, setGo] = useState(false)
  const [shown, setShown] = useState('')
  useEffect(() => {
    const ts = [setTimeout(() => setGo(true), 40), setTimeout(() => onDone(), ms + HOLD_MS)]
    times.forEach((t, k) => ts.push(setTimeout(() => setShown(names[k]), t)))
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sk-roulette">
      <svg viewBox="0 0 200 200" className="sk-wheel" focusable="false" aria-hidden="true">
        <circle cx="100" cy="100" r="98" className="sk-ring" />
        {ticks.map((t) => <line key={t.deg} x1="100" y1={t.long ? 10 : 14} x2="100" y2="6" className={t.long ? 'sk-tick long' : 'sk-tick'} transform={`rotate(${t.deg} 100 100)`} />)}
        <g className="sk-ball" style={{ transform: go ? `rotate(${deg}deg)` : 'none', transitionDuration: `${ms}ms` }}><circle cx="100" cy="24" r="7" /></g>
      </svg>
      <span className="sk-wheel-name">{shown}</span>
    </div>
  )
}
