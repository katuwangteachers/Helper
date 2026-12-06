// Race roster (plan "picker", RC6c): every number on the track has its name here, on the left of the window.
// Only this small component re-renders while the race runs (the leader and the progress are read about 4 times a second from the camera animation).
import { useEffect, useState } from 'react'
import { FIELD } from './raceField.js'

export default function RaceRoster({ f, list, cols, phase, root }) {
  const [st, setSt] = useState({ rank: null, p: 0 })
  useEffect(() => {
    if (phase !== 'play') return undefined
    const read = () => {
      const el = root.current && root.current.querySelector('.rc-cam')
      const an = el && el.getAnimations ? el.getAnimations()[0] : null
      const pr = an && an.effect ? an.effect.getComputedTiming().progress : 0
      const k = Math.max(0, Math.min(FIELD.N, Math.round((pr || 0) * FIELD.N)))
      const xs = f.racers.map((r) => r.x[k])
      const idx = xs.map((_, i) => i).sort((a, b) => xs[b] - xs[a] || a - b)
      const rank = []; idx.forEach((i, pos) => { rank[i] = pos })
      const p = Math.max(0, Math.min(1, xs[idx[0]] / FIELD.L))
      const key = rank.join()
      setSt((o) => (o.key === key && Math.abs(o.p - p) < 0.004 ? o : { key, rank, p }))
    }
    read()
    const t = setInterval(read, 250)
    return () => clearInterval(t)
  }, [phase, f, root])
  const reveal = phase === 'reveal'
  const n = list.length
  // Placement: the live order while running; at the reveal the winner is first, the others keep their order at the finish.
  const rank = list.map((_, i) => {
    if (!reveal) return st.rank ? st.rank[i] : i
    const w = f.racers.findIndex((r) => r.win)
    const xs = f.racers.map((r) => r.x[FIELD.N])
    const idx = xs.map((_, j) => j).filter((j) => j !== w).sort((p1, p2) => xs[p2] - xs[p1] || p1 - p2)
    return i === w ? 0 : idx.indexOf(i) + 1
  })
  return (
    <aside className="rc-roster" style={{ '--n': n }} aria-hidden="true">
      <p className="rc-rh">{'\u{1F3C1}'}</p>
      <ol>
        {list.map((nm, i) => {
          const win = reveal && f.racers[i].win
          const cls = `${win ? 'is-win' : reveal ? 'is-dim' : rank[i] === 0 ? 'is-lead' : ''}`
          return (<li key={i} className={cls} style={{ '--r': rank[i] }}><b>{rank[i] + 1}</b><i style={{ background: cols[i] }}>{i + 1}</i><span>{nm}</span>{win && <em>{'\u{1F451}'}</em>}</li>)
        })}
      </ol>
      <div className="rc-rbar"><b style={{ transform: `scaleX(${reveal ? 1 : st.p})` }} /><u>{'\u{1F3C1}'}</u></div>
    </aside>
  )
}
