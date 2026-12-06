import { useCallback, useEffect, useRef, useState } from 'react'
import { leaveMs, leaveVars } from './leave.js'

const rectOf = (sel) => { const el = sel ? document.querySelector(sel) : null; return el ? el.getBoundingClientRect() : null }

// start() folds the overlay into the stage box, then calls onDone once. If the overlay goes away first, onDone still runs once.
export default function useLeave(box, { k = 1, onDone, stage = '.pk-stage', plate = '.rk-plate', aim = '.pk-center' }) {
  const [leaving, setLeaving] = useState(false)
  const started = useRef(false)
  const fired = useRef(false)
  const timer = useRef(0)
  const done = useRef(onDone)
  done.current = onDone
  const fire = useCallback(() => { if (fired.current) return; fired.current = true; clearTimeout(timer.current); done.current() }, [])
  const start = useCallback(() => {
    if (started.current) return
    started.current = true
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const el = box.current
    let vars = null
    if (el && !reduced) {
      const m = (aim || '').split(',').map((s) => rectOf(s.trim())).find(Boolean) || null
      vars = leaveVars({ stage: rectOf(stage), plate: rectOf(plate), aim: m }, window.innerWidth, window.innerHeight)
    }
    if (el && vars) Object.entries(vars).forEach(([n, v]) => el.style.setProperty(n, v))
    const ms = leaveMs(k, reduced || !vars)
    if (el) el.style.setProperty('--lm', `${ms}ms`)
    setLeaving(true)
    timer.current = setTimeout(fire, ms)
  }, [box, k, stage, plate, aim, fire])
  useEffect(() => () => { if (started.current) fire(); else clearTimeout(timer.current) }, [fire])
  return { leaving, start }
}
