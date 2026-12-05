// comply C8: the hook every pop-up calls. The rules themselves are in lib/dialogFocus.js (pure, tested).
import { useEffect } from 'react'
import { tabbables, nextTarget } from '../lib/dialogFocus.js'

const stack = [] // pop-ups on screen, last = on top; only the top one traps Tab

// ref: the pop-up's box (give it tabIndex={-1}). Call once in every pop-up component.
export function useDialogFocus(ref) {
  useEffect(() => {
    const box = ref.current
    if (!box) return undefined
    const id = {}
    const opener = document.activeElement
    stack.push(id)
    if (!box.contains(document.activeElement)) (tabbables(box)[0] || box).focus({ preventScroll: true }) // a field with autoFocus already has it
    const onKey = (e) => {
      if (e.key !== 'Tab' || e.defaultPrevented || stack[stack.length - 1] !== id) return
      const to = nextTarget(tabbables(box), document.activeElement, e.shiftKey)
      if (to === undefined) return
      e.preventDefault()
      if (to) to.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(id), 1)
      if (opener && opener !== document.body && document.contains(opener) && typeof opener.focus === 'function') opener.focus({ preventScroll: true })
    }
  }, [ref])
}
