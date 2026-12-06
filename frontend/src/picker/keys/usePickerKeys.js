import { useEffect, useRef } from 'react'
import { actionFor } from './keys.js'

// The keys of the page. `h` = what the page can do now: { mode, setMode, onHelp, toggleMute, pick: {...}, groups: {...} }.
// A key does what its button does, and nothing when the button is off. F and Esc are in stage/useFullScreen.js.
export default function usePickerKeys(h) {
  const live = useRef(h)
  live.current = h
  useEffect(() => {
    const onKey = (e) => {
      const c = live.current
      const id = actionFor(e, c.mode, { modalOpen: !!document.querySelector('[aria-modal="true"]') })
      if (!id) return
      e.preventDefault()
      const pk = c.pick; const gr = c.groups
      switch (id) {
        case 'help': c.onHelp(); break
        case 'modePick': c.setMode('pick'); break
        case 'modeGroups': c.setMode('groups'); break
        case 'mute': c.toggleMute(); break
        case 'pick': if (pk.canPick) pk.doPick(); break
        case 'putBack': if (pk.canPutBack) pk.doPutBack(); break
        case 'startOver': if (pk.canStartOver) pk.doStartOver(); break
        case 'preview': if (pk.canPreview) pk.doPreview(); break
        case 'deal': if (gr.canDeal) gr.doDeal(); break
        case 'previewGroups': if (gr.canPreview) gr.doPreview(); break
        default: break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
