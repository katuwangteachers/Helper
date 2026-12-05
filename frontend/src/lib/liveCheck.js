// s18: what the live camera says about one frame. A quick look (no QR, no straightening): are the black squares there, and is the sheet big enough?
// `scale` = full camera width / the width of the frame given here, so the dpi guess is for the photo that the shutter takes.
import { scanSheet } from './scan.js'

export const MIN_DPI = 150

export function frameStatus(img, { paper, scale = 1 } = {}) {
  let r
  try { r = scanSheet(img, { papers: paper ? [paper] : undefined, quick: true, detectSide: Math.max(img.width, img.height) }) } catch { r = { ok: false } }
  if (!r.ok) return { level: 'none', text: 'Looking for the sheet. Fit the whole sheet in the frame, flat and well lit.', found: 0 }
  const dpi = Math.round(r.dpi * scale)
  if (r.found < 6) return { level: 'partial', text: 'Almost. Keep all four corners and the middle of both long sides in view.', found: r.found, dpi }
  if (dpi < MIN_DPI) return { level: 'partial', text: 'Move a little closer.', found: r.found, dpi }
  return { level: 'good', text: 'Good photo. Hold still, then press the shutter.', found: r.found, dpi }
}

// Can this page open a live camera? (Needs a secure address: localhost, https or the PC itself. A phone on http://192.168... cannot.)
export const liveCameraOk = (w = typeof window !== 'undefined' ? window : {}) =>
  !!(w.isSecureContext && w.navigator?.mediaDevices?.getUserMedia)
