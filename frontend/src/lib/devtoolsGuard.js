// Deterrent only: keeps curious users out of the browser developer tools. It cannot stop a determined person (the browser belongs to
// the user, and nothing here is a security boundary), it only blocks the usual ways in. Blocks right-click (except in text fields),
// F12, Ctrl/Cmd+Shift+I/J/C, Ctrl/Cmd+U, and covers the page while a docked developer panel is detected. Normal use (copy, paste,
// zoom, phones) is not affected. Off in `dev.py` (Vite dev mode), so the developer can still debug. No React in here, so it is tested.

export const GUARD_BLOCKED_KEYS = (e) => {
  const k = String(e.key || '').toLowerCase()
  const mod = e.ctrlKey || e.metaKey
  if (k === 'f12') return true
  if (mod && e.shiftKey && (k === 'i' || k === 'j' || k === 'c')) return true
  if (mod && e.altKey && (k === 'i' || k === 'j' || k === 'u' || k === 'c')) return true // macOS Cmd+Option
  if (mod && !e.shiftKey && !e.altKey && k === 'u') return true // view source
  return false
}

export const isGuardExempt = () => { try { return !!import.meta.env?.DEV } catch { return false } }

const inTextField = (el) => !!(el && el.closest && el.closest('input, textarea, [contenteditable="true"], [contenteditable=""]'))
const THRESHOLD = 280 // px: a docked developer panel is much larger than any sidebar, scroll bar or window frame

export const panelLooksOpen = (w) => (w.outerWidth - w.innerWidth > THRESHOLD) || (w.outerHeight - w.innerHeight > THRESHOLD)

// Phones (the on-screen keyboard shrinks the page) and a zoomed page (the page size changes, the window does not) look like an open panel
// to the size check, so it is skipped for both. The keys and the right-click block still apply.
export const sizeCheckApplies = (w, dpr0) => {
  try { if (w.matchMedia && w.matchMedia('(pointer: coarse)').matches) return false } catch { /* ignore */ }
  if (dpr0 && w.devicePixelRatio && Math.abs(w.devicePixelRatio - dpr0) > 0.01) return false
  return true
}

export function installDevtoolsGuard(win = window, doc = document, exempt = isGuardExempt) {
  let cover = null, hits = 0
  const dpr0 = win.devicePixelRatio || 1
  const show = () => {
    if (cover) return
    cover = doc.createElement('div')
    cover.setAttribute('role', 'alert')
    cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#1E262C;color:#fff;display:grid;place-items:center;text-align:center;padding:2rem;font:600 1.1rem system-ui,sans-serif'
    cover.textContent = 'Developer tools are not allowed in this app. Close them to continue.'
    doc.body.appendChild(cover)
  }
  const hide = () => { if (cover) { cover.remove(); cover = null } }
  const onKey = (e) => { if (exempt() || !GUARD_BLOCKED_KEYS(e)) return; e.preventDefault(); e.stopPropagation() }
  const onMenu = (e) => { if (exempt() || inTextField(e.target)) return; e.preventDefault() }
  const tick = () => {
    if (exempt() || !sizeCheckApplies(win, dpr0)) { hits = 0; hide(); return }
    if (panelLooksOpen(win)) { hits += 1; if (hits >= 2) show() } else { hits = 0; hide() }
  }
  doc.addEventListener('keydown', onKey, true)
  doc.addEventListener('contextmenu', onMenu, true)
  const timer = win.setInterval(tick, 1000)
  return () => {
    doc.removeEventListener('keydown', onKey, true)
    doc.removeEventListener('contextmenu', onMenu, true)
    win.clearInterval(timer)
    hide()
  }
}
