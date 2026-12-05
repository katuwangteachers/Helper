import { useCallback, useEffect, useRef, useState } from 'react'
import { TICKET_REFRESH_MS, POLL_FAST_MS, POLL_SLOW_MS, getStatus, makeTicket, sendLang, disconnectPhone, getLanUrls, drainInbox, pickBase, phoneUrl } from './phoneLink.js'

// s33: the laptop's side of phone connect, for the Check page.
// - While the Check page is open it asks the PC every 1.5 s (5 s when idle) whether a phone is connected and pictures are waiting,
//   and hands each picture to onFiles (the page's add()).
// - While `open` and no phone is connected it keeps a fresh QR ticket and 6-digit code (new every 45 s, each lasts 60 s and works once).
// - Only one phone at a time. The phone follows `lang`.
export function usePhoneLink({ open, lang, onFiles }) {
  const [connected, setConnected] = useState(false)
  const [taken, setTaken] = useState(0) // pictures received from the phone connected now
  const [ticket, setTicket] = useState(null) // { ticket, pin }
  const [urls, setUrls] = useState(null) // null = not asked yet
  const [chosen, setChosen] = useState('')
  const [problem, setProblem] = useState('') // 'ticket' when the PC could not make a code
  const seen = useRef(new Set())
  const total = useRef(0)
  const was = useRef(false)
  const openRef = useRef(false)
  openRef.current = !!open
  const onFilesRef = useRef(onFiles)
  onFilesRef.current = onFiles
  const langRef = useRef(lang)
  langRef.current = lang
  const base = pickBase(urls, chosen)

  // The status loop, with the drain.
  useEffect(() => {
    let alive = true
    let timer
    let busy = false
    const tick = async () => {
      let fast = false
      if (!busy) {
        busy = true
        try {
          const s = await getStatus()
          if (!alive) return
          if (s.connected && !was.current) { total.current = 0; setTaken(0) } // a new phone: count from zero
          was.current = s.connected
          setConnected(s.connected)
          fast = s.connected || s.waiting > 0
          if (s.waiting > 0) {
            const n = await drainInbox({ seen: seen.current, count: total.current, onFile: (f) => onFilesRef.current([f]) })
            total.current += n
            if (alive && n) setTaken(total.current)
          }
        } catch { /* the PC does not answer for a moment: try again */ } finally { busy = false }
      }
      if (alive) timer = setTimeout(tick, fast || openRef.current ? POLL_FAST_MS : POLL_SLOW_MS)
    }
    tick()
    return () => { alive = false; clearTimeout(timer) }
  }, [])

  // The PC's own addresses, for the QR (the window itself is on 127.0.0.1, which a phone cannot use).
  useEffect(() => {
    if (!open) return
    let alive = true
    getLanUrls().then((u) => { if (alive) setUrls(u) }).catch(() => { if (alive) setUrls([]) })
    return () => { alive = false }
  }, [open])

  // A fresh ticket while the pop-up is open and no phone is in.
  useEffect(() => {
    if (!open || connected || !base) { setTicket(null); return undefined }
    let alive = true
    const make = async () => {
      try {
        const t = await makeTicket(langRef.current)
        if (!alive) return
        if (t.connected) return // the next status round shows it
        setTicket({ ticket: t.ticket, pin: t.pin }); setProblem('')
      } catch { if (alive) setProblem('ticket') }
    }
    make()
    const refresh = setInterval(make, TICKET_REFRESH_MS)
    return () => { alive = false; clearInterval(refresh) }
  }, [open, connected, base])

  // The phone follows the laptop's language.
  useEffect(() => { if (connected) sendLang(lang) }, [lang, connected])

  const disconnect = useCallback(async () => { await disconnectPhone(); setConnected(false); was.current = false; setTicket(null) }, [])

  return { connected, taken, ticket, qrText: phoneUrl(base, ticket?.ticket), base, urls, chosen: base, setChosen, problem, disconnect }
}
