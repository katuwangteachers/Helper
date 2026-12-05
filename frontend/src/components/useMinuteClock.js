import { useEffect, useState } from 'react'
import { msToNextMinute } from '../lib/clockText.js'

// lively L3: ONE clock for the whole sign-in stage (the clock text and the scenery read the same `now`).
// Wakes once a minute, exactly when the minute changes; sleeps while the window is hidden; re-syncs when it comes back.
export default function useMinuteClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer = 0
    const stop = () => { clearTimeout(timer); timer = 0 }
    const arm = () => {
      stop()
      if (typeof document !== 'undefined' && document.hidden) return
      timer = setTimeout(() => { setNow(new Date()); arm() }, msToNextMinute(new Date()) + 30)
    }
    const wake = () => { if (document.hidden) stop(); else { setNow(new Date()); arm() } }
    arm()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    return () => { stop(); document.removeEventListener('visibilitychange', wake); window.removeEventListener('focus', wake) }
  }, [])
  return now
}
