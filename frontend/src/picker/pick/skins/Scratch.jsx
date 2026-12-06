import { useEffect, useMemo, useState } from 'react'
import { HOLD_MS, scratchRows } from '../skins.js'

// Scratch card: silver foil (the emblem's silver) over the name; a gold coin scratches it off row by row, back and forth.
const ROWS = 6
export default function Scratch({ winner, ms, onDone }) {
  const rows = useMemo(() => scratchRows(ms, ROWS), [ms])
  const [step, setStep] = useState(0) // rows scratched so far
  useEffect(() => {
    const ts = [setTimeout(() => onDone(), ms + HOLD_MS)]
    rows.forEach((r, i) => ts.push(setTimeout(() => setStep(i + 1), r.start + 30)))
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const cur = Math.min(Math.max(step - 1, 0), ROWS - 1)
  const row = rows[cur]
  const coinLeft = step === 0 ? '8%' : (row.fromLeft ? '92%' : '8%')
  return (
    <div className="sk-scratch">
      <span className="sk-scratch-name">{winner}</span>
      <div className="sk-foil" aria-hidden="true">
        {rows.map((r, i) => <i key={i} className="sk-foil-row" style={{ transform: step > i ? 'scaleX(0)' : 'none', transformOrigin: r.fromLeft ? 'right' : 'left', transitionDuration: `${r.dur}ms` }} />)}
      </div>
      <i className="sk-coin" style={{ left: coinLeft, top: `${((cur + 0.5) / ROWS) * 100}%`, opacity: step > ROWS ? 0 : 1, transitionDuration: `${row.dur}ms, ${row.dur}ms, 200ms` }} />
    </div>
  )
}
