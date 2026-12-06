import { useCallback, useEffect, useRef, useState } from 'react'
import { escLeaves, fullKeyOk } from './present.js'

// Full screen for the stage layer (`ref` = the element that holds the stage and the Pick button).
// It asks the browser for real full screen; if the browser refuses (or has none), the layer still fills the app window
// (CSS class `full`). Leaving by the browser's own Esc is noticed (fullscreenchange). Round, history and switched-off items
// are not touched: they live in the page, not here.
export default function useFullScreen(ref) {
  const [full, setFull] = useState(false)
  const native = useRef(false)   // the browser really is in full screen because of us
  const wanted = useRef(false)   // we still want full screen (a slow request must not win after Exit)
  const live = useRef(false)
  live.current = full

  const enter = useCallback(() => {
    wanted.current = true
    setFull(true)
    const el = ref.current
    try {
      const p = el && el.requestFullscreen ? el.requestFullscreen() : null
      if (p && p.then) {
        p.then(() => {
          if (wanted.current) native.current = true
          else if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
        }, () => { native.current = false })
      }
    } catch { native.current = false }
  }, [ref])

  const exit = useCallback(() => {
    wanted.current = false
    setFull(false)
    if (native.current && document.fullscreenElement) { try { document.exitFullscreen().catch(() => {}) } catch { /* nothing to leave */ } }
    native.current = false
  }, [])

  const toggle = useCallback(() => (live.current ? exit() : enter()), [enter, exit])

  useEffect(() => {
    const onChange = () => { if (native.current && !document.fullscreenElement) { native.current = false; wanted.current = false; setFull(false) } }
    const onKey = (e) => {
      const modalOpen = !!document.querySelector('[aria-modal="true"]')
      if (fullKeyOk(e, modalOpen)) { e.preventDefault(); toggle() } else if (escLeaves(e, { full: live.current, modalOpen })) exit()
    }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
      if (native.current && document.fullscreenElement) { try { document.exitFullscreen().catch(() => {}) } catch { /* gone */ } }
    }
  }, [toggle, exit])

  // While the layer fills the app window, the side panel and the top bar of the app cannot be reached by Tab.
  useEffect(() => {
    if (!full) return undefined
    const els = Array.from(document.querySelectorAll('.shell > .sidebar, .shell .content > .topbar'))
    els.forEach((el) => { el.inert = true })
    return () => els.forEach((el) => { el.inert = false })
  }, [full])

  return { full, enter, exit, toggle }
}
