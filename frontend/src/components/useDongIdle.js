import { useEffect, useRef, useState } from 'react'
import { idleAt, idleWait } from '../lib/dongLife.js'

// avatar A8: how long nobody has touched the page while Dong's bubble is up: 'awake', 'wrist', 'yawn' or 'doze' (rules in lib/dongLife.js).
// Pointer, keyboard, wheel or the window coming back wake him. One timeout at a time; moving the pointer only writes a number.
// `active` is false for no bubble, motion not allowed or a hidden window, and then he stays awake and nothing is scheduled.
const WAKE = ['pointermove', 'pointerdown', 'keydown', 'wheel']
export default function useDongIdle(active) {
  const [stage, setStage] = useState('awake')
  const live = useRef('awake')
  useEffect(() => {
    live.current = 'awake'
    setStage('awake')
    if (!active) return undefined
    let start = Date.now()
    let timer = 0
    const tick = () => {
      clearTimeout(timer)
      timer = 0
      const ms = Date.now() - start
      const next = idleAt(ms)
      if (next !== live.current) { live.current = next; setStage(next) }
      const wait = idleWait(ms)
      if (wait !== null && !document.hidden) timer = setTimeout(tick, wait)
    }
    const wake = () => { start = Date.now(); if (live.current !== 'awake') tick() }
    const seen = () => { if (!document.hidden) wake() }
    WAKE.forEach((e) => window.addEventListener(e, wake, { passive: true }))
    document.addEventListener('visibilitychange', seen)
    tick()
    return () => {
      clearTimeout(timer)
      WAKE.forEach((e) => window.removeEventListener(e, wake))
      document.removeEventListener('visibilitychange', seen)
    }
  }, [active])
  return stage
}
