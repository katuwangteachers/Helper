import { useEffect, useState } from 'react'
import { BAR_IDLE_MS } from './present.js'

// Is the idle-fade bar idle? `active` = full screen on, `fades` = barFades(...). Mouse move, a tap, a key: the bar comes back.
export default function useIdleBar(active, fades) {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!active || !fades) { setIdle(false); return undefined }
    let timer
    const poke = () => { setIdle(false); clearTimeout(timer); timer = setTimeout(() => setIdle(true), BAR_IDLE_MS) }
    const evs = ['pointermove', 'pointerdown', 'touchstart', 'keydown']
    evs.forEach((ev) => window.addEventListener(ev, poke, { passive: true }))
    poke()
    return () => { evs.forEach((ev) => window.removeEventListener(ev, poke)); clearTimeout(timer) }
  }, [active, fades])
  return idle
}
