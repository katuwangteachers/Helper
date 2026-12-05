import { useEffect, useState } from 'react'
import { dayKey, readNet, readCached, writeCached, fetchMoonOffset } from '../lib/skyNet.js'

// sky S8: the phase shift from the internet check, 0 until (and unless) an answer arrives. Paints at once from the same-day saved value, asks at most
// once a day, and does nothing when the person turned the internet check off or the computer is offline. Off effects do not stop it (it draws nothing by itself).
export default function useMoonOffset() {
  const [offset, setOffset] = useState(() => (readNet() ? readCached(dayKey()) ?? 0 : 0))
  useEffect(() => {
    if (!readNet()) { setOffset(0); return undefined }
    const day = dayKey()
    if (readCached(day) != null) return undefined
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return undefined
    let live = true
    fetchMoonOffset(day).then((o) => { if (live && o != null) { writeCached(day, o); setOffset(o) } })
    return () => { live = false }
  }, [])
  return offset
}
