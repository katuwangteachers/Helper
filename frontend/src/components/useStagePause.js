import { useEffect, useState } from 'react'
import { SETTLE_MS } from '../lib/calm.js'

// lively L4: the scene pauses while the window is hidden, and settles when the form has had focus for more than a minute.
// Returns { paused }. No timer runs while the window is hidden.
export default function useStagePause(rootRef) {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden)
  const [settled, setSettled] = useState(false)

  useEffect(() => {
    const on = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])

  useEffect(() => {
    const root = rootRef.current
    if (!root || hidden) return undefined
    let timer = 0
    const stop = () => { clearTimeout(timer); timer = 0 }
    const inForm = (el) => !!el && typeof el.closest === 'function' && !!el.closest('.auth-main')
    const onIn = (e) => { if (inForm(e.target) && !timer) timer = setTimeout(() => setSettled(true), SETTLE_MS) }
    const onOut = (e) => { if (!inForm(e.relatedTarget)) { stop(); setSettled(false) } }
    root.addEventListener('focusin', onIn)
    root.addEventListener('focusout', onOut)
    return () => { stop(); root.removeEventListener('focusin', onIn); root.removeEventListener('focusout', onOut) }
  }, [rootRef, hidden])

  return { paused: hidden || settled }
}
