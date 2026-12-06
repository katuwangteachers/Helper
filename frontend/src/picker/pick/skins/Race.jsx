import { useEffect, useMemo, useState } from 'react'
import { HOLD_MS, RACE_LANES, animalEmoji, raceRuns, spotChips } from '../skins.js'

// Race: ruled lanes, one animal per name (the animal is chosen under the Style row). The winner's animal is the only one that crosses the line.
export default function Race({ items, winner, ms, animal, onDone }) {
  const { chips, runs } = useMemo(() => {
    const c = spotChips(items, winner, RACE_LANES)
    return { chips: c.chips, runs: raceRuns(c.chips.length, c.at, ms) }
  }, [items, winner, ms])
  const [go, setGo] = useState(false)
  useEffect(() => {
    const ts = [setTimeout(() => setGo(true), 60), setTimeout(() => onDone(), ms + HOLD_MS)]
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const icon = animalEmoji(animal)
  return (
    <div className="sk-race">
      {chips.map((t, i) => (
        <div key={i} className={`sk-lane${runs[i].to === 100 ? ' win' : ''}`}>
          <span className="sk-lane-name">{t}</span>
          <div className="sk-track">
            <i className="sk-runner" style={{ left: go ? `${runs[i].to}%` : '0%', transitionDuration: `${runs[i].dur}ms` }}><b>{icon}</b></i>
          </div>
        </div>
      ))}
      <i className="sk-line" />
    </div>
  )
}
