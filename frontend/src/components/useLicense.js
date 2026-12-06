import { useCallback, useEffect, useState } from 'react'
import { licenseStatus, licenseRevocationCheck, CHANGED_EVENT } from '../lib/license.js'

// The license status for the whole app. Read once, again when a change was refused (402), when a code was saved, and when the window
// comes back into view, and just after midnight (a long-open app passes the end date while nobody is looking, and the header countdown is a day count). A failed read keeps what was known: never blocks.
export default function useLicense() {
  const [st, setSt] = useState(null)
  const refresh = useCallback(() => licenseStatus().then(setSt).catch(() => {}), [])
  useEffect(() => {
    refresh()
    licenseRevocationCheck().then((r) => { if (r?.changed) refresh() }).catch(() => {}) // devlock S8: in the background, once when Katuwang opens; never blocks
    const visible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener(CHANGED_EVENT, refresh)
    document.addEventListener('visibilitychange', visible)
    // The countdown must change by itself when a new day starts, even if the window stays open all night.
    let timer
    const midnight = () => {
      const now = new Date()
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5)
      timer = setTimeout(() => { refresh(); midnight() }, Math.max(next - now, 1000))
    }
    midnight()
    return () => { clearTimeout(timer); window.removeEventListener(CHANGED_EVENT, refresh); document.removeEventListener('visibilitychange', visible) }
  }, [refresh])
  return [st, refresh]
}
