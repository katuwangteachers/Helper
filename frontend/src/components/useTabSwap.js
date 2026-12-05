import { useEffect } from 'react'
import { prefersReducedMotion } from '../lib/motion.js'

// transitions T2: when a tab (role="tab") or a segmented switch (.seg) is pressed, whatever sits after it in the same block eases in again.
// One listener for the whole app (dialogs included); the class is removed when the animation ends, so nothing is left on the element.
// It never changes state or markup; with reduced motion it does nothing.
const GROUP = '.seg, [role="tablist"]'
export default function useTabSwap() {
  useEffect(() => {
    if (prefersReducedMotion()) return undefined
    const on = (e) => {
      if (prefersReducedMotion()) return // checked at click time, so the Effects setting works at once
      const btn = e.target?.closest?.('button')
      const group = btn?.closest?.(GROUP)
      if (!group || btn.disabled) return
      requestAnimationFrame(() => requestAnimationFrame(() => {
        let host = group
        for (let up = 0; up < 2 && host && !host.nextElementSibling; up += 1) host = host.parentElement
        for (let el = host?.nextElementSibling; el; el = el.nextElementSibling) {
          if (el.classList.contains('modal-foot') || el.classList.contains('swap-in')) continue
          el.classList.add('swap-in')
          el.addEventListener('animationend', () => el.classList.remove('swap-in'), { once: true })
        }
      }))
    }
    document.addEventListener('click', on)
    return () => document.removeEventListener('click', on)
  }, [])
}
