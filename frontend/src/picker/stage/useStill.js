import { useEffect, useState } from 'react'
import { IDLE_MS, isStill } from './waiting.js'

// Is the waiting stage still? Reduced motion, hidden window, and no touch for a minute (like the sign-in scene).
// `effects` is the app's level ('full' | other); the page passes it from useEffects when wired (one line).
export default function useStill(effects = 'full') {
  const [reduced, setReduced] = useState(() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } })
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden')
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    let mq; let timer
    const onMq = (e) => setReduced(e.matches)
    try { mq = window.matchMedia('(prefers-reduced-motion: reduce)'); mq.addEventListener('change', onMq) } catch { /* old browser */ }
    const onVis = () => setHidden(document.visibilityState === 'hidden')
    const poke = () => { setIdle(false); clearTimeout(timer); timer = setTimeout(() => setIdle(true), IDLE_MS) }
    document.addEventListener('visibilitychange', onVis)
    for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, poke, { passive: true })
    poke()
    return () => {
      if (mq) mq.removeEventListener('change', onMq)
      document.removeEventListener('visibilitychange', onVis)
      for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) window.removeEventListener(ev, poke)
      clearTimeout(timer)
    }
  }, [])
  return isStill({ effects, reduced, hidden, idleMs: idle ? IDLE_MS : 0 })
}
