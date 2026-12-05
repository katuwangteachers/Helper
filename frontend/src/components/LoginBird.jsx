import { useEffect, useState } from 'react'
import { FLIGHT_MS, birdPlan, minuteSeed } from '../lib/calm.js'

// lively L4: a small bird crosses every 40 to 90 seconds (the gap is fixed by the minute, so it is the same in a test).
// Sits inside the scene svg. Nothing runs while paused (hidden window, settled form) and it is not drawn at all in Calm.
// Shape and colour come from loginScene.css / authMotion.css (--scene-bird); at night the css hides it.
export default function LoginBird({ paused = false }) {
  const [s, setS] = useState({ phase: 'wait', n: 0, lane: 0 })
  useEffect(() => {
    if (paused) return undefined
    let id
    if (s.phase === 'wait') {
      const p = birdPlan(minuteSeed(Date.now()) + s.n)
      id = setTimeout(() => setS({ phase: 'fly', n: s.n, lane: p.lane }), p.delaySec * 1000)
    } else {
      id = setTimeout(() => setS({ phase: 'wait', n: s.n + 1, lane: s.lane }), FLIGHT_MS)
    }
    return () => clearTimeout(id)
  }, [paused, s])
  if (paused || s.phase !== 'fly') return null
  return (
    <g className={`ls-bird ls-by${s.lane}`}>
      <g className="ls-fly"><path className="ls-wing" d="M-14 0Q-7 -10 0 0Q7 -10 14 0" /></g>
    </g>
  )
}
