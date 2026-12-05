import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { rollValue, staggerMs, prefersReducedMotion, typedSlice } from '../lib/motion.js'

// brandtheme S5. Everything is visible by default; these hooks only add motion on top, and do nothing for reduced motion.

// Cards rise in one after another the first time they scroll into view. `ref` is any container; `selector` picks the cards.
// Cards are hidden (class "rv") only after this runs, before the first paint, and the classes are removed again when done.
export function useReveal(ref, selector = '.tool-card, .setup') {
  useLayoutEffect(() => {
    const root = ref.current
    if (!root || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return undefined
    const els = [...root.querySelectorAll(selector)]
    const timers = []
    const clear = (el) => { el.classList.remove('rv', 'rv-in'); el.style.removeProperty('--rv-d') }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        io.unobserve(e.target)
        const el = e.target
        el.classList.add('rv-in')
        el.addEventListener('transitionend', (ev) => { if (ev.propertyName === 'opacity') clear(el) })
        timers.push(setTimeout(() => clear(el), 1800))
      }
    }, { threshold: 0.05 })
    els.forEach((el) => {
      const idx = [...el.parentElement.children].indexOf(el)
      el.style.setProperty('--rv-d', `${staggerMs(idx)}ms`)
      el.classList.add('rv')
      io.observe(el)
    })
    return () => { io.disconnect(); timers.forEach(clearTimeout); els.forEach(clear) }
  }, [ref, selector])
}

// A number that rolls up from 0 to `target` once (and again if the target changes).
export function useCountUp(target, ms = 900) {
  const [v, setV] = useState(() => (prefersReducedMotion() ? rollValue(target, 1) : 0))
  useEffect(() => {
    if (prefersReducedMotion()) { setV(rollValue(target, 1)); return undefined }
    let raf = 0, start = null
    const step = (ts) => {
      if (start === null) start = ts
      const p = Math.min(1, (ts - start) / ms)
      setV(rollValue(target, p))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

// True while the tab is hidden: used to pause the slow Home watermark.
export function useTabHidden() {
  const [hidden, setHidden] = useState(typeof document !== 'undefined' && document.hidden)
  useEffect(() => {
    const on = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  return hidden
}

// Typewriter: types `text` one character at a time after `delay` ms, once `start` is true. The caller keeps the full text in the layout
// (see .tw in brand.css) so nothing jumps. With an `id` it plays once per session; later visits show the finished text at once.
// Reduced motion shows the finished text at once. If the text changes (language switch) while or after typing, the new text is shown whole.
const TYPED = new Set()
export function useTypewriter(text, { speed = 40, delay = 0, start = true, id = '' } = {}) {
  const skip = prefersReducedMotion() || (id !== '' && TYPED.has(id))
  const [done, setDone] = useState(skip)
  const [n, setN] = useState(0)
  const full = useRef(text)
  full.current = text
  useEffect(() => {
    if (!start || done) return undefined
    let iv = 0
    const go = setTimeout(() => {
      let i = 0
      iv = setInterval(() => {
        i += 1
        setN(i)
        if (i >= Array.from(full.current).length) { clearInterval(iv); if (id) TYPED.add(id); setDone(true) }
      }, speed)
    }, delay)
    return () => { clearTimeout(go); clearInterval(iv) }
  }, [start, done, speed, delay, id])
  return { text: done ? text : typedSlice(text, n), typing: start && !done, done }
}
