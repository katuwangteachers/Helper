import { useEffect, useState } from 'react'
import { HOLD_MS } from '../skins.js'

// Claw machine: a slate claw slides over, drops onto the paper tag, closes and lifts it. The tag turns its face to the name only when it is up.
export default function Claw({ winner, ms, onDone }) {
  const [step, setStep] = useState(0) // 0 start, 1 over the tag, 2 down, 3 closed and lifting
  useEffect(() => {
    const ts = [setTimeout(() => setStep(1), 40), setTimeout(() => setStep(2), Math.round(ms * 0.35)), setTimeout(() => setStep(3), Math.round(ms * 0.6)), setTimeout(() => onDone(), ms + HOLD_MS)]
    return () => ts.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const t = (f) => `${Math.round(ms * f)}ms`
  const left = step === 0 ? '12%' : '50%'
  const lift = step === 2 ? '-8%' : '-80%'
  return (
    <div className="sk-clawbox">
      <i className="sk-rail" />
      <div className="sk-claw" style={{ left, transform: `translate(-50%, ${lift})`, transitionDuration: `${t(step === 1 ? 0.3 : 0.25)}, ${t(step === 1 ? 0.3 : 0.25)}` }}>
        <i className="sk-cable" />
        <div className="sk-head">
          <svg viewBox="0 0 60 36" focusable="false" aria-hidden="true"><path d="M30 0v10" className="sk-claw-line" /><path className="sk-claw-line" d={step === 3 ? 'M30 10C24 12 22 22 26 32M30 10C36 12 38 22 34 32' : 'M30 10C18 12 10 22 8 32M30 10C42 12 50 22 52 32'} /></svg>
          {step === 3 && <div className="sk-tag held"><i className="sk-string" /><span>{winner}</span></div>}
        </div>
      </div>
      {step < 3 && <div className="sk-tag floor"><i className="sk-string" /><span>?</span></div>}
    </div>
  )
}
