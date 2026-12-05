// sky S2: the one place that knows whether effects are on. No React; the browser parts are injected so a test needs no browser.
// It sets <html data-effects="on|off"> (effects.css stops all animation under "off"), re-decides when the choice or the computer's
// "reduce motion" changes, and runs the one-time frame-rate check for Automatic after the page has settled.
import { readChoice, writeChoice, readSpecs, resolveEffects, needsProbe, readProbe, writeProbe, clearProbe, frameProbe } from './effects.js'

export const PROBE_DELAY_MS = 800 // let the first paint and the entrance animations finish before measuring

export function createEffects(env = {}) {
  const win = env.win ?? globalThis.window
  const nav = env.nav ?? globalThis.navigator
  const doc = env.doc ?? globalThis.document
  const storage = env.storage
  const raf = env.raf ?? ((cb) => win.requestAnimationFrame(cb))
  const now = env.now ?? (() => globalThis.performance.now())
  const later = env.later ?? ((fn) => setTimeout(fn, PROBE_DELAY_MS))
  const listeners = new Set()
  let snap = null
  let probing = false
  let started = false

  const compute = () => {
    const choice = readChoice(storage)
    const specs = readSpecs(win, nav, readProbe(storage))
    const r = resolveEffects(choice, specs)
    const next = { choice, level: r.level, reason: r.reason, reduced: !!specs.reduced, probing }
    try { if (doc?.documentElement) doc.documentElement.dataset.effects = r.level === 'off' ? 'off' : 'on' } catch { /* no page */ }
    if (!snap || Object.keys(next).some((k) => snap[k] !== next[k])) { snap = next; listeners.forEach((f) => f()) }
    return snap
  }

  const runProbe = (force = false) => {
    if (probing) return
    const specs = readSpecs(win, nav)
    if (!force && !needsProbe(readChoice(storage), specs, readProbe(storage))) return
    const go = () => {
      if (probing) return
      probing = true; compute()
      frameProbe(raf, now).then((ms) => { writeProbe(ms, storage) }).catch(() => {}).finally(() => { probing = false; compute() })
    }
    if (doc?.hidden) { const on = () => { if (!doc.hidden) { doc.removeEventListener('visibilitychange', on); later(go) } }; doc.addEventListener('visibilitychange', on) } else later(go)
  }

  return {
    getSnapshot: () => snap ?? compute(),
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    start() {
      if (started) return
      started = true
      compute()
      try {
        const mq = win?.matchMedia?.('(prefers-reduced-motion: reduce)')
        mq?.addEventListener?.('change', compute)
      } catch { /* the choice still works */ }
      runProbe()
    },
    setChoice(c) { writeChoice(c, storage); compute(); runProbe() },
    recheck() { clearProbe(storage); compute(); runProbe(true) },
  }
}

export const effects = createEffects()
