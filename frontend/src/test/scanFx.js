// Shared helpers for the scan tests (s15b): a pretend photo of a sheet drawn through a perspective, with shadow and noise.
import { emptyTest, emptyPart } from '../lib/tests.js'
import { buildSheet, DEFAULT_PRINT } from '../lib/sheet.js'
import { homography, applyH, invert3 } from '../lib/scan.js'

// ---- a pretend photo: draw the sheet's rects, circles and lines through a perspective, add shadow and noise ----
export function photo(sheet, quadPx, iw, ih, { shade = 0.3, noise = 6, seed = 3, skipMid = false, bg = 95 } = {}) {
  const W = sheet.w, H = sheet.h
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], quadPx) // mm -> px
  const inv = invert3(Hm)
  const img = new Float32Array(iw * ih), mx = new Float32Array(iw * ih), my = new Float32Array(iw * ih)
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
    const [u, v] = applyH(inv, x + 0.5, y + 0.5), i = y * iw + x
    mx[i] = u; my[i] = v
    img[i] = u >= 0 && u <= W && v >= 0 && v <= H ? 238 : bg
  }
  const INK = 28
  const bbox = (pts) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    return [Math.max(0, Math.floor(Math.min(...xs)) - 1), Math.max(0, Math.floor(Math.min(...ys)) - 1), Math.min(iw - 1, Math.ceil(Math.max(...xs)) + 1), Math.min(ih - 1, Math.ceil(Math.max(...ys)) + 1)]
  }
  const paint = (box, hit) => { for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) { const i = y * iw + x; if (hit(mx[i], my[i])) img[i] = INK } }
  for (const e of sheet.pages[0].els) {
    if (e.t === 'rect') {
      if (skipMid && e.mark && Math.abs(e.y + e.h / 2 - H / 2) < 1) continue
      const p = [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]].map(([a, b]) => applyH(Hm, a, b))
      if (e.fill && e.fill !== 'none') paint(bbox(p), (u, v) => u >= e.x && u <= e.x + e.w && v >= e.y && v <= e.y + e.h)
      else if (e.stroke) { const t = (e.sw || 0.3) / 2 + 0.1; paint(bbox(p), (u, v) => u >= e.x - t && u <= e.x + e.w + t && v >= e.y - t && v <= e.y + e.h + t && !(u > e.x + t && u < e.x + e.w - t && v > e.y + t && v < e.y + e.h - t)) }
    } else if (e.t === 'circle') {
      const p = [[e.x - e.r, e.y - e.r], [e.x + e.r, e.y + e.r], [e.x - e.r, e.y + e.r], [e.x + e.r, e.y - e.r]].map(([a, b]) => applyH(Hm, a, b))
      const t = Math.max(e.sw || 0.3, 0.3) / 2 + 0.1
      paint(bbox(p), (u, v) => { const d = Math.hypot(u - e.x, v - e.y); return e.fill && e.fill !== 'none' ? d <= e.r : Math.abs(d - e.r) <= t })
    } else if (e.t === 'line') {
      const p = [[e.x1, e.y1], [e.x2, e.y2]].map(([a, b]) => applyH(Hm, a, b)), t = (e.sw || 0.3) / 2 + 0.1
      const dx = e.x2 - e.x1, dy = e.y2 - e.y1, L2 = dx * dx + dy * dy || 1
      paint(bbox(p), (u, v) => { const s = Math.max(0, Math.min(1, ((u - e.x1) * dx + (v - e.y1) * dy) / L2)); return Math.hypot(u - (e.x1 + s * dx), v - (e.y1 + s * dy)) <= t })
    }
  }
  let seedV = seed
  const rnd = () => { seedV = (seedV * 16807) % 2147483647; return seedV / 2147483647 }
  const data = new Uint8ClampedArray(iw * ih)
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) data[y * iw + x] = img[y * iw + x] * (1 - shade * (x / iw) * (0.5 + y / ih / 2)) + (rnd() - 0.5) * noise * 2
  return { data, width: iw, height: ih, gray: true }
}

export const school = { schoolName: 'Sta. Ines IHS', schoolYear: '2026-2027' }
export const makeSheet = (paper = 'a4', opts = {}) => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 'test_abc123xyz'; t.title = 'Quiz'
  t.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 10 }]
  return buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, paper, ...opts } })
}
// quad of the sheet corners (TL, TR, BR, BL) in a 1300 x 1700 picture; `turn` = quarter turns
// about A4 shape with some perspective, in a 1950 x 2550 picture (about 160 dpi, like a modest phone photo)
export const IW = 1950, IH = 2550
export const QUAD = [[315, 240], [1635, 300], [1575, 2100], [240, 2040]]
// the same sheet laid on its side: n quarter turns of the picture (the picture itself becomes 2550 x 1950 when n is odd)
export const turned = (quad, n) => { let q = quad, w = IW, h = IH; for (let k = 0; k < n; k++) { q = q.map(([x, y]) => [h - y, x]); [w, h] = [h, w] } return { q, w, h } }

