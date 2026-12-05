// comply C8b: the phone menu drawer (Sidebar on screens 860px or narrower). Open: focus goes in, Tab stays inside, focus returns to the menu button on close.
// Closed on a narrow screen: the drawer is `inert`, so Tab cannot reach its hidden buttons. Wide screens: nothing changes.
// The rules are the same pure ones as for pop-ups (lib/dialogFocus.js).
import { useEffect } from 'react'
import { tabbables, nextTarget } from '../lib/dialogFocus.js'

export const DRAWER_QUERY = '(max-width: 860px)'

export function useDrawerFocus(ref, open) {
  useEffect(() => {
    const el = ref.current
    if (!el || typeof window === 'undefined' || !window.matchMedia) return undefined
    const mq = window.matchMedia(DRAWER_QUERY)
    let opener = null
    const sync = () => { if (mq.matches && !open) el.setAttribute('inert', ''); else el.removeAttribute('inert') }
    sync()
    mq.addEventListener?.('change', sync)
    let onKey = null
    if (open && mq.matches) {
      opener = document.activeElement
      const first = tabbables(el)[0]
      if (first) first.focus({ preventScroll: true })
      onKey = (e) => {
        if (e.key !== 'Tab' || e.defaultPrevented) return
        const to = nextTarget(tabbables(el), document.activeElement, e.shiftKey)
        if (to === undefined) return
        e.preventDefault()
        if (to) to.focus()
      }
      window.addEventListener('keydown', onKey)
    }
    return () => {
      mq.removeEventListener?.('change', sync)
      if (onKey) {
        window.removeEventListener('keydown', onKey)
        if (opener && opener !== document.body && document.contains(opener) && typeof opener.focus === 'function') opener.focus({ preventScroll: true })
      }
    }
  }, [ref, open])
}
