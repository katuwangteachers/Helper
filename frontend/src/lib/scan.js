// Scan reading, part 1 (s15). Pure functions on pixels: no React, no storage, no packages.
// scanSheet() takes a photo or scan of ONE answer sheet and returns the sheet straightened to a fixed size
// (6 pixels per mm, grey), so the bubble reader (s16) can look for every bubble at its known place (sheet.js `bubbles`).
// Steps: grey -> local threshold -> dark blobs -> square-ish blobs -> the 4 corner marks (+ 2 middle marks)
// -> which way the paper is turned and which paper -> perspective fix -> QR side check for upside down.
import { PAPERS } from './sheet.js'
import { readQr } from './qrRead.js'

export const PX_MM = 6 // pixels per mm of the straightened sheet
export const MARK_C = 8.5 // centre of a corner mark from the sheet edge (6 mm + half of 5 mm), same as sheet.js
// Mark centres in mm on a W x H sheet: top-left, top-right, middle-left, middle-right, bottom-left, bottom-right.
export const markCenters = (W, H) => [[MARK_C, MARK_C], [W - MARK_C, MARK_C], [MARK_C, H / 2], [W - MARK_C, H / 2], [MARK_C, H - MARK_C], [W - MARK_C, H - MARK_C]]

// ---- pixels ----
export function toGray({ data, width: w, height: h }) {
  const g = new Uint8ClampedArray(w * h)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8
  return { data: g, width: w, height: h, gray: true } // `gray`: already grey, so nothing turns it grey a second time (detectCorners, scanSheet)
}

// Average blocks of f x f pixels so the search runs on about `maxSide` pixels. Returns { data, width, height, f }.
export function shrink(g, maxSide = 1200) {
  const f = Math.max(1, Math.ceil(Math.max(g.width, g.height) / maxSide))
  if (f === 1) return { ...g, f: 1 }
  const w = Math.floor(g.width / f), h = Math.floor(g.height / f), out = new Uint8ClampedArray(w * h), n = f * f
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0
    for (let yy = 0; yy < f; yy++) { const row = (y * f + yy) * g.width + x * f; for (let xx = 0; xx < f; xx++) s += g.data[row + xx] }
    out[y * w + x] = s / n
  }
  return { data: out, width: w, height: h, f }
}

// Dark pixels (1) = darker than `ratio` (82%) of the average around them. A big window copes with shadows and uneven light.
// `cap`: and darker than this grey level. The first try is strict (black ink); the later tries in PASSES are for photos where the
// printed squares came out grey and soft (dim light, a blurred or small photo, a toner-saving printer).
export function darkMask(g, ratio = 0.82, cap = 150) {
  const { data, width: w, height: h } = g
  const k = Math.max(25, (Math.round(Math.min(w, h) / 20) | 1)), r = k >> 1
  const I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) { row += data[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row }
  }
  const bin = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]
      const mean = sum / ((x1 - x0) * (y1 - y0))
      const v = data[y * w + x]
      if (v < mean * ratio && v < cap) bin[y * w + x] = 1
    }
  }
  return bin
}

// Connected dark blobs (4-neighbours): { area, cx, cy, x0, y0, w, h }.
export function components(bin, w, h) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), out = []
  for (let i = 0; i < w * h; i++) {
    if (!bin[i] || seen[i]) continue
    let sp = 0, area = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0
    stack[sp++] = i; seen[i] = 1
    while (sp) {
      const p = stack[--sp], x = p % w, y = (p / w) | 0
      area++; sx += x; sy += y
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      if (x > 0 && bin[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1 }
      if (x < w - 1 && bin[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1 }
      if (y > 0 && bin[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w }
      if (y < h - 1 && bin[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w }
    }
    out.push({ area, cx: sx / area + 0.5, cy: sy / area + 0.5, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 })
  }
  return out
}

// A solid, roughly square blob that is not tiny and not huge: a registration mark (or a shaded bubble).
export const squarish = (c, maxSide) =>
  c.area >= 25 && c.w >= 5 && c.h >= 5 && c.w / c.h > 0.55 && c.w / c.h < 1.8 && c.area / (c.w * c.h) >= 0.62 && Math.max(c.w, c.h) <= 0.12 * maxSide

// The tries for finding the squares, strict first. [ratio, cap, solid]: `solid` = also check the blob fills its corners like a square
// (a shaded bubble, a letter or a stain is roundish or ragged), which the looser masks need because they let more things in.
export const PASSES = [[0.82, 150, false], [0.88, 205, true], [0.92, 235, true]]
function cornerFill(bin, w, c) {
  const q = Math.max(2, Math.round(Math.min(c.w, c.h) * 0.2)); let on = 0, all = 0
  for (const [ox, oy] of [[0, 0], [c.w - q, 0], [0, c.h - q], [c.w - q, c.h - q]]) for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) { all++; if (bin[(c.y0 + oy + y) * w + c.x0 + ox + x]) on++ }
  return on / all
}
// Square-ish blobs of one try: { comps (all blobs), strict, wide }. `keep` is the shape test for the strict list.
function marksOfPass(small, maxSide, [ratio, cap, solid], loose = null) {
  const bin = darkMask(small, ratio, cap), comps = components(bin, small.width, small.height)
  const sq = (c) => !solid || cornerFill(bin, small.width, c) >= 0.4
  return { strict: comps.filter((c) => squarish(c, maxSide) && sq(c)), wide: loose ? comps.filter((c) => loose(c, maxSide) && sq(c)) : [], solid: comps.filter((c) => squarish(c, maxSide) && cornerFill(bin, small.width, c) >= 0.4) } // `solid`: filled corners like a square, never a shaded bubble
}

// A sheet found with the loose masks lets more things in, so a fit of four stray blobs is possible. Believe it when both middle
// squares lined up too, or when the edges of the paper (if they can be seen) agree with where its corners are.
function believable(f, toPx, gray, papers, cache) {
  if (f.mids.length === 2 && f.err <= 8) return true
  if (cache.fb === undefined) cache.fb = paperFallback(gray, papers)
  const fb = cache.fb
  if (!fb) return true // no paper to compare with
  const tol = 25 / Math.hypot(fb.H[0], fb.H[3])
  return fb.corners.every((c) => f.q.some((m) => dist(c, toPx(m)) < tol))
}

// ---- perspective ----
const mul3 = (a, b) => { const o = new Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j]; return o }
export function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g
  const det = a * A + b * B + c * C
  if (!det || !Number.isFinite(det)) return null
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det]
}
export const applyH = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w] }

// Homography that maps the points `src` onto `dst` (4 or more pairs, least squares). Null when the points are degenerate.
export function homography(src, dst) {
  const S1 = 1000, S2 = 300, n = src.length
  const AtA = Array.from({ length: 8 }, () => new Array(9).fill(0)) // augmented with Atb
  const add = (row, rhs) => { for (let i = 0; i < 8; i++) { for (let j = 0; j < 8; j++) AtA[i][j] += row[i] * row[j]; AtA[i][8] += row[i] * rhs } }
  for (let i = 0; i < n; i++) {
    const x = src[i][0] / S1, y = src[i][1] / S1, u = dst[i][0] / S2, v = dst[i][1] / S2
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u)
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v)
  }
  for (let c = 0; c < 8; c++) { // Gauss with partial pivoting
    let p = c
    for (let r = c + 1; r < 8; r++) if (Math.abs(AtA[r][c]) > Math.abs(AtA[p][c])) p = r
    if (Math.abs(AtA[p][c]) < 1e-12) return null
    ;[AtA[c], AtA[p]] = [AtA[p], AtA[c]]
    for (let r = 0; r < 8; r++) {
      if (r === c) continue
      const m = AtA[r][c] / AtA[c][c]
      for (let k = c; k < 9; k++) AtA[r][k] -= m * AtA[c][k]
    }
  }
  const h = AtA.map((row, i) => row[8] / row[i])
  const Hn = [...h, 1]
  return mul3([S2, 0, 0, 0, S2, 0, 0, 0, 1], mul3(Hn, [1 / S1, 0, 0, 0, 1 / S1, 0, 0, 0, 1]))
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// ---- finding the sheet among the square blobs ----
// Take the four outermost blobs as corners, try the 4 ways to turn the paper and each paper size, and keep the
// combination whose two middle marks land where they should. A 180 degree turn fits equally well: `twin` says so.
// K = how many of the outermost blobs each corner may choose from (1 = the single outermost, the fast normal case). With K > 1 every
// combination is tried and the one whose middle marks line up wins: a solid blob of about the mark's size beyond the sheet (the red
// camera logo of a phone watermark, a dark knot in the wood) cannot then take a corner away from the real square.
function fitQuad(quad, pool, papers) {
  let best = null
  for (let r = 0; r < 4; r++) {
    const q = [0, 1, 2, 3].map((i) => quad[(i + r) % 4])
    for (const P of papers) {
      const W = P.w, H = P.h, c = MARK_C
      const H0 = homography(q.map((m) => [m.cx, m.cy]), [[c, c], [W - c, c], [W - c, H - c], [c, H - c]])
      if (!H0) continue
      const mids = []
      let err = 0
      for (const target of [[c, H / 2], [W - c, H / 2]]) {
        let bm = null, bd = 7
        for (const m of pool) {
          if (q.includes(m)) continue
          const d = dist(applyH(H0, m.cx, m.cy), target)
          if (d < bd) { bd = d; bm = m }
        }
        if (bm) { mids.push(bm); err += bd } else err += 3
      }
      // The middle marks only prove the middle; the paper size is told by the shape of the four corners.
      const wpx = (dist([q[0].cx, q[0].cy], [q[1].cx, q[1].cy]) + dist([q[3].cx, q[3].cy], [q[2].cx, q[2].cy])) / 2
      const hpx = (dist([q[0].cx, q[0].cy], [q[3].cx, q[3].cy]) + dist([q[1].cx, q[1].cy], [q[2].cx, q[2].cy])) / 2
      err += 30 * Math.abs(wpx / hpx - (W - 2 * c) / (H - 2 * c))
      if (!best || err < best.err - 1e-9) best = { err, r, paper: P, q, mids }
      else if (best && Math.abs(err - best.err) < 0.6 && P === best.paper && (r + 2) % 4 === best.r) best.twin = true
    }
  }
  return best
}

function evalPool(pool, papers, K = 1) {
  if (pool.length < 4) return null
  const top = (f) => [...pool].sort((a, b) => f(a) - f(b)).slice(0, K) // the K blobs furthest out in the direction of f
  const TLs = top((c) => c.cx + c.cy), BRs = top((c) => -(c.cx + c.cy)), TRs = top((c) => -(c.cx - c.cy)), BLs = top((c) => c.cx - c.cy)
  let best = null
  for (const TL of TLs) for (const TR of TRs) for (const BR of BRs) for (const BL of BLs) {
    const quad = [TL, TR, BR, BL]
    if (new Set(quad).size < 4) continue
    const fit = fitQuad(quad, pool, papers)
    if (fit && (!best || fit.err < best.err - 1e-9)) best = fit
  }
  return best
}

// Groups of blobs of about one size (area within 1.7x of each other), biggest group first. The six registration squares are all
// printed the same size, while stray things at the edge of a photo (the watermark text a phone stamps under the picture, a knot in
// the wood, a letter) are another size. A group has at least 4 blobs; at most 10 groups, one per size step.
export function sizeGroups(cands) {
  const seen = new Set(), groups = []
  for (const ref of cands) {
    const key = Math.round(Math.log2(Math.max(1, ref.area)) * 2)
    if (seen.has(key)) continue
    seen.add(key)
    const g = cands.filter((c) => c.area <= ref.area * 1.7 && c.area >= ref.area / 1.7)
    if (g.length >= 4) groups.push(g)
  }
  return groups.sort((a, b) => b.length - a.length).slice(0, 10)
}

export function findSheet(cands, papers) {
  let best = evalPool(cands, papers)
  const weak = () => !best || best.err > 8 || best.mids.length < 2
  if (best && weak()) { // a stray blob may have taken a corner: try again without each corner
    for (const drop of best.q) {
      const alt = evalPool(cands.filter((c) => c !== drop), papers)
      if (alt && alt.err < best.err - 1) best = alt
    }
  }
  if (weak()) { // still not a sheet: other blobs (a phone's watermark logo and text, wood) may sit further out than the real squares
    const alt = evalPool(cands, papers, 3)
    if (alt && (!best || alt.err < best.err - 1)) best = alt
  }
  if (weak()) { // ... and the same among blobs of the marks' size only
    for (const pool of sizeGroups(cands)) {
      const alt = evalPool(pool, papers, 3)
      if (alt && (!best || alt.err < best.err - 1)) best = alt
    }
  }
  return best
}

// ---- straightening ----
// `H` maps photo pixels to mm; `src` is the grey photo. Returns the sheet at PX_MM pixels per mm.
export function warpGray(src, H, W, Hh, pxmm = PX_MM) {
  const inv = invert3(H)
  const ow = Math.round(W * pxmm), oh = Math.round(Hh * pxmm), out = new Uint8ClampedArray(ow * oh)
  const { data, width: sw, height: sh } = src
  for (let y = 0; y < oh; y++) {
    const my = (y + 0.5) / pxmm
    for (let x = 0; x < ow; x++) {
      const mx = (x + 0.5) / pxmm
      const d = inv[6] * mx + inv[7] * my + inv[8]
      const px = (inv[0] * mx + inv[1] * my + inv[2]) / d - 0.5, py = (inv[3] * mx + inv[4] * my + inv[5]) / d - 0.5
      if (px < 0 || py < 0 || px >= sw - 1 || py >= sh - 1) { out[y * ow + x] = 255; continue }
      const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, i = y0 * sw + x0
      out[y * ow + x] = data[i] * (1 - fx) * (1 - fy) + data[i + 1] * fx * (1 - fy) + data[i + sw] * (1 - fx) * fy + data[i + sw + 1] * fx * fy
    }
  }
  return { data: out, width: ow, height: oh, pxmm, w: W, h: Hh }
}

// `H` (picture px -> mm) followed by a half turn of the sheet of W x Hh mm.
export const turnH = (H, W, Hh) => [W * H[6] - H[0], W * H[7] - H[1], W * H[8] - H[2], Hh * H[6] - H[3], Hh * H[7] - H[4], Hh * H[8] - H[5], H[6], H[7], H[8]]

export function rotate180(g) {
  const n = g.data.length, out = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) out[i] = g.data[n - 1 - i]
  return { ...g, data: out }
}

// ---- QR side: count rows that cross a QR finder square (dark, light, dark x3, light, dark: 1:1:3:1:1) ----
export function finderRows(g, x0mm, y0mm, x1mm, y1mm) {
  const px = g.pxmm, xa = Math.max(0, Math.floor(x0mm * px)), xb = Math.min(g.width, Math.ceil(x1mm * px)), ya = Math.max(0, Math.floor(y0mm * px)), yb = Math.min(g.height, Math.ceil(y1mm * px))
  const hist = new Array(256).fill(0)
  for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) hist[g.data[y * g.width + x]]++
  const total = (xb - xa) * (yb - ya)
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let wB = 0, sB = 0, bestV = 0, thr = 128
  for (let t = 0; t < 256; t++) { // Otsu
    wB += hist[t]; if (!wB) continue
    const wF = total - wB; if (!wF) break
    sB += t * hist[t]
    const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2
    if (v > bestV) { bestV = v; thr = t }
  }
  let rows = 0
  for (let y = ya; y < yb; y++) {
    const runs = []
    let cur = g.data[y * g.width + xa] <= thr, len = 0
    for (let x = xa; x < xb; x++) {
      const d = g.data[y * g.width + x] <= thr
      if (d === cur) len++; else { runs.push([cur, len]); cur = d; len = 1 }
    }
    runs.push([cur, len])
    let hit = false
    for (let i = 0; i + 4 < runs.length && !hit; i++) {
      if (!runs[i][0]) continue
      const u = (runs[i][1] + runs[i + 1][1] + runs[i + 3][1] + runs[i + 4][1] + runs[i + 2][1] / 3) / 5
      if (u < 2) continue
      const ok = (n, k) => Math.abs(n - k * u) <= 0.6 * u * k + 0.5
      if (ok(runs[i][1], 1) && ok(runs[i + 1][1], 1) && ok(runs[i + 2][1], 3) && ok(runs[i + 3][1], 1) && ok(runs[i + 4][1], 1)) hit = true
    }
    if (hit) rows++
  }
  return rows
}

// ---- s19b: the four corner squares placed by hand ----
// corners: four photo points [x, y] in picture pixels, in clockwise order from any corner. The turn is found by the
// shape (the sheet is taller than wide); an upside down sheet is found by the QR afterwards, as for a found sheet.
function fromCorners(gray, corners, P, fail, noGuess = false) {
  const q = corners.map(([x, y]) => [Number(x), Number(y)])
  if (q.length !== 4 || q.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return fail('Place all four corner handles on the photo.')
  const want = (P.w - 2 * MARK_C) / (P.h - 2 * MARK_C)
  let best = null
  for (let r = 0; r < 4; r++) {
    const p = [0, 1, 2, 3].map((i) => q[(i + r) % 4])
    const err = Math.abs((dist(p[0], p[1]) + dist(p[3], p[2])) / (dist(p[0], p[3]) + dist(p[1], p[2])) - want)
    if (!best || err < best.err - 1e-9) best = { err, r, p }
  }
  const mm = [[MARK_C, MARK_C], [P.w - MARK_C, MARK_C], [P.w - MARK_C, P.h - MARK_C], [MARK_C, P.h - MARK_C]]
  const H = homography(best.p, mm)
  if (!H || best.p.some((p, i) => { const [x, y] = applyH(H, p[0], p[1]); return !Number.isFinite(x) || dist([x, y], mm[i]) > 0.5 })) return fail('The photo could not be straightened with those corners. Put each handle on a corner square, going round the sheet.')
  const pxPerMm = dist(best.p[0], best.p[1]) / (P.w - 2 * MARK_C)
  const dpi = Math.round(pxPerMm * 25.4)
  const flags = ['You placed the corners by hand. The two middle squares were not used, so the middle of the sheet may be a little off.']
  if (dpi < 150) flags.push(`The photo is small (about ${dpi} dpi). Bubbles may be hard to read. Take it closer or scan at 200 dpi or more.`)
  return finish(gray, H, P, { flags, found: 4, res: 0, dpi, r: best.r, dst: mm, noGuess })
}

// ---- s19c: help for the "Place the corners" dialog: find the squares, turn the sheet upright, show it flat ----
// Put four photo points in clockwise order so that the first side is the short one (the sheet is taller than wide).
// Returns { p, r } where r = quarter turns used (0 to 3) when the points were given as TL, TR, BR, BL of the sheet.
export function orderCorners(pts, P) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4
  const q = [...pts].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx)) // clockwise on screen
  const want = (P.w - 2 * MARK_C) / (P.h - 2 * MARK_C)
  let best = null
  for (let r = 0; r < 4; r++) {
    const p = [0, 1, 2, 3].map((i) => q[(i + r) % 4])
    const err = Math.abs((dist(p[0], p[1]) + dist(p[3], p[2])) / (dist(p[0], p[3]) + dist(p[1], p[2])) - want)
    if (!best || err < best.err - 1e-9) best = { err, r, p }
  }
  return best
}

// A looser square test for a dim or crowded photo (a smudge or a thumb may have changed a mark's shape a little).
const loose = (c, maxSide) => c.area >= 16 && c.w >= 4 && c.h >= 4 && c.w / c.h > 0.4 && c.w / c.h < 2.5 && c.area / (c.w * c.h) >= 0.45 && Math.max(c.w, c.h) <= 0.2 * maxSide

// Three marks make a right-angled corner with the right side ratio: the fourth is the missing one. Biggest such triple wins.
function threeMarks(cands, P, size) {
  const want = (P.w - 2 * MARK_C) / (P.h - 2 * MARK_C), pool = cands.slice(0, 40)
  let best = null
  for (let b = 0; b < pool.length; b++) for (let a = 0; a < pool.length; a++) for (let c = a + 1; c < pool.length; c++) {
    if (a === b || c === b) continue
    const A = pool[a], B = pool[b], C = pool[c]
    const ux = A.cx - B.cx, uy = A.cy - B.cy, vx = C.cx - B.cx, vy = C.cy - B.cy
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy)
    if (!lu || !lv) continue
    const cos = (ux * vx + uy * vy) / (lu * lv)
    if (Math.abs(cos) > 0.5) continue // about a right angle, perspective allowed
    const ratio = Math.min(lu, lv) / Math.max(lu, lv)
    if (Math.abs(ratio - want) > 0.28 * want) continue
    const D = [A.cx + C.cx - B.cx, A.cy + C.cy - B.cy]
    const m = 0.06 * Math.max(size[0], size[1])
    if (D[0] < -m || D[1] < -m || D[0] > size[0] + m || D[1] > size[1] + m) continue
    const area = lu * lv
    if (!best || area > best.area) best = { area, pts: [[A.cx, A.cy], [B.cx, B.cy], [C.cx, C.cy], D] }
  }
  return best
}

// A pool with a missing corner can fit a half-size "sheet" (the top half of A4 turned on its side has the same shape).
// Tell by looking for one more mark of the same size in line with the mark columns, but beyond the supposed sheet.
function tooSmall(f, pool) {
  const P = f.paper, c = MARK_C
  const H0 = homography(f.q.map((m) => [m.cx, m.cy]), [[c, c], [P.w - c, c], [P.w - c, P.h - c], [c, P.h - c]])
  if (!H0) return false
  const med = [...f.q].map((m) => m.area).sort((a, b) => a - b)[1]
  return pool.some((m) => {
    if (f.q.includes(m) || m.area < 0.6 * med || m.area > 1.8 * med) return false
    const [x, y] = applyH(H0, m.cx, m.cy)
    const inCol = Math.abs(x - c) < 6 || Math.abs(x - (P.w - c)) < 6, inRow = Math.abs(y - c) < 6 || Math.abs(y - (P.h - c)) < 6
    const out = x < c - 6 || x > P.w - c + 6 || y < c - 6 || y > P.h - c + 6
    return out && ((inCol && Math.abs(y - P.h / 2) < 3 * P.h) || (inRow && Math.abs(x - P.w / 2) < 3 * P.h))
  })
}

// Find the four corner squares of one sheet in a photo. img as for scanSheet; opts.papers as there.
// Returns { ok, corners (4 points in picture pixels, going round the sheet from its top left), cands (every square-ish
// spot in picture pixels, for snapping), found (4 or 3), guessed, paper, turns } or { ok: false, reason, cands }.
export function detectCorners(img, opts = {}) {
  const keys = opts.papers?.length ? opts.papers : PAPERS.map((p) => p.value)
  const papers = PAPERS.filter((p) => keys.includes(p.value))
  const gray = img.gray ? img : toGray(img)
  const small = shrink(gray, opts.detectSide || 1200)
  const maxSide = Math.max(small.width, small.height)
  const toPx = (m) => [m.cx * small.f, m.cy * small.f]
  const good = (r, pool) => r && r.err <= 14 && !tooSmall(r, pool)
  const P = papers[0] || PAPERS[0]
  let cands = [], weak = null, three = null
  const cache = {}
  for (const [pi, pass] of PASSES.entries()) { // strict first, then the looser tries for grey, soft squares
    const { strict, wide, solid } = marksOfPass(small, maxSide, pass, loose)
    if (!cands.length || wide.length > cands.length) cands = wide.map(toPx)
    let f = strict.length >= 4 ? findSheet(strict, papers) : null, loosely = pi > 0
    if (!good(f, strict)) { f = wide.length >= 4 ? findSheet(wide, papers) : null; loosely = true }
    if (good(f, wide)) {
      const out = { ok: true, corners: f.q.map(toPx), cands: wide.map(toPx), found: 4, guessed: false, paper: f.paper.value, turns: f.r }
      if (!loosely || believable(f, toPx, gray, papers, cache)) return out
      if (!weak) weak = out // fits, but nothing confirms it: used only if the paper itself cannot be found
      continue
    }
    if (!three) { // three solid squares make a right-angled corner with the right shape: the fourth is the missing one. Kept, not used yet:
      const t = threeMarks([...solid].sort((a, b) => b.area - a.area), P, [small.width, small.height]) // a looser try may still find all four
      if (t) {
        const o = orderCorners(t.pts, P)
        const hpx = (dist(o.p[0], o.p[3]) + dist(o.p[1], o.p[2])) / 2
        if (hpx >= 0.25 * maxSide) three = { ok: true, corners: o.p.map(([x, y]) => [x * small.f, y * small.f]), cands: wide.map(toPx), found: 3, guessed: true, paper: P.value, turns: o.r } // a tiny quad is not a sheet
      }
    }
  }
  if (cache.fb === undefined) cache.fb = paperFallback(gray, papers) // no squares to go by: the edges of the paper (and any squares near where they should be)
  const fb = cache.fb
  const byPaper = fb && { ok: true, corners: fb.corners, cands, found: fb.found >= 4 ? 4 : 0, guessed: true, byPaper: true, paper: fb.P.value, turns: 0 }
  if (three) { // the three squares, unless the paper edges with several real squares on them say otherwise
    const tol = fb ? 25 / Math.hypot(fb.H[0], fb.H[3]) : 0
    if (!fb || fb.found < 4 || fb.corners.filter((c) => three.corners.some((p) => dist(c, p) < tol)).length >= 3) return three // the guessed fourth corner is not compared
  }
  if (byPaper) return byPaper
  if (weak) return weak
  return { ok: false, reason: 'No black corner squares were found by themselves.', cands }
}

// The sheet seen flat and upright, small, for a quick look while the handles move. corners: four points in the pixels of `gray`.
// Returns { ok, rect (grey, pxmm 3), upsideDown } or { ok: false }.
export function previewSheet(gray, corners, P, pxmm = 3, turnFn = null) {
  const q = corners.map(([x, y]) => [Number(x), Number(y)])
  if (q.length !== 4 || q.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return { ok: false }
  const small = shrink(gray, 1400), pts = q.map(([x, y]) => [x / small.f, y / small.f])
  const o = orderCorners(pts, P)
  const mm = [[MARK_C, MARK_C], [P.w - MARK_C, MARK_C], [P.w - MARK_C, P.h - MARK_C], [MARK_C, P.h - MARK_C]]
  const H = homography(o.p, mm)
  if (!H || o.p.some((p, i) => { const [x, y] = applyH(H, p[0], p[1]); return !Number.isFinite(x) || dist([x, y], mm[i]) > 0.5 })) return { ok: false }
  let rect = warpGray(small, H, P.w, P.h, pxmm)
  const top = finderRows(rect, P.w - 34, 8, P.w - 10, 36), bottom = finderRows(rect, 10, P.h - 36, 34, P.h - 8)
  let upsideDown = false
  // turnFn (an imported sheet): decides by the sheet's own bubbles, `(rect) => 'yes' | 'no' | 'unknown'`; Katuwang's header and QR are not there to go by
  const fin = top >= 8 && top >= 3 * bottom ? 'no' : bottom >= 8 && bottom >= 3 * top ? 'yes' : 'unknown', ink = inkTurn(rect, P)
  const verdict = turnFn ? turnFn(rect) : ink !== 'unknown' ? ink : fin
  if (verdict === 'yes') { rect = rotate180(rect); upsideDown = true } // the header (heavy end of the sheet) leads, as in scanSheet
  return { ok: true, rect, upsideDown, turned: o.r % 2 === 1 || upsideDown }
}

// The paper's four corners in a photo: the biggest bright area, taken at its extreme points.
export function paperQuad(g) {
  const s = shrink(g, 700), { data, width: w, height: h } = s
  const hist = new Array(256).fill(0)
  for (let i = 0; i < data.length; i++) hist[data[i]]++
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let wB = 0, sB = 0, bestV = 0, thr = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = data.length - wB; if (!wF) break
    sB += t * hist[t]
    const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2
    if (v > bestV) { bestV = v; thr = t }
  }
  const bin = new Uint8Array(w * h)
  for (let i = 0; i < bin.length; i++) bin[i] = data[i] > thr ? 1 : 0
  const big = components(bin, w, h).sort((a, b) => b.area - a.area)[0]
  if (!big || big.area < 0.25 * w * h) return null
  if (big.area > 0.96 * w * h || Math.sqrt(bestV) / data.length < 12) return null // the whole picture is one tone: there is no paper edge to find
  let tl = null, tr = null, br = null, bl = null
  for (let y = big.y0; y < big.y0 + big.h; y++) for (let x = big.x0; x < big.x0 + big.w; x++) {
    if (!bin[y * w + x]) continue
    const s1 = x + y, s2 = x - y
    if (!tl || s1 < tl.s) tl = { s: s1, x, y }
    if (!br || s1 > br.s) br = { s: s1, x, y }
    if (!tr || s2 > tr.s) tr = { s: s2, x, y }
    if (!bl || s2 < bl.s) bl = { s: s2, x, y }
  }
  return [tl, tr, br, bl].map((p) => [p.x * s.f, p.y * s.f])
}


// ---- no squares found: find the sheet itself (the paper on the table) ----
// The paper's edges give a rough fit (paper size from its shape); the grey squares that are near where the six marks should be
// then pull it into place. Returns { P, H (picture px -> mm), found (marks used), dst (their mm), res, dpi, corners (the four
// corner marks in picture px) } or null when no sheet-shaped bright area is there.
export function paperFallback(gray, papers) {
  const q = paperQuad(gray)
  if (!q) return null
  const wpx = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, hpx = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2
  const quad = wpx > hpx ? [q[3], q[0], q[1], q[2]] : q // taller than wide: turn the corners a quarter if not
  const asp = Math.min(wpx, hpx) / Math.max(wpx, hpx)
  const P = [...papers].sort((a, b) => Math.abs(asp - a.w / a.h) - Math.abs(asp - b.w / b.h))[0]
  if (!P || Math.abs(asp - P.w / P.h) / (P.w / P.h) > 0.12) return null
  let H = homography(quad, [[0, 0], [P.w, 0], [P.w, P.h], [0, P.h]])
  if (!H) return null
  const small = shrink(gray, 1200), maxSide = Math.max(small.width, small.height)
  const pool = []
  for (const pass of PASSES) for (const c of marksOfPass(small, maxSide, pass, loose).wide) {
    const x = c.cx * small.f, y = c.cy * small.f
    if (!pool.some((o) => Math.abs(o[0] - x) + Math.abs(o[1] - y) < 3 * small.f)) pool.push([x, y])
  }
  const targets = markCenters(P.w, P.h)
  const CORNERS = [0, 1, 5, 4] // top left, top right, bottom right, bottom left of markCenters(): the order the rest of this file uses
  const corner4 = CORNERS.map((i) => targets[i])
  let found = 0, dst = corner4, res = 0
  for (const reach of [14, 6, 3]) { // a photo that cuts the paper off at its edge starts far out
    const src = [], to = [], used = new Set(), idx = []
    const mapped = pool.map(([x, y]) => applyH(H, x, y))
    targets.forEach((t, ti) => {
      let bi = -1, bd = reach
      mapped.forEach((m, i) => { const d = dist(m, t); if (d < bd && !used.has(i)) { bd = d; bi = i } })
      if (bi >= 0) { used.add(bi); src.push(pool[bi]); to.push(t); idx.push(ti) }
    })
    if (src.length < 4) break
    const next = homography(src, to)
    if (!next || next.some((v) => !Number.isFinite(v))) break
    const r = src.reduce((t, p, i) => t + dist(applyH(next, p[0], p[1]), to[i]), 0) / src.length
    if (r > 2) break
    H = next; found = src.length; res = r; dst = [...corner4, ...idx.filter((i) => i === 2 || i === 3).map((i) => targets[i])]
  }
  const inv = invert3(H), k = Math.hypot(H[0], H[3])
  return { P, H, found, dst, res, dpi: Math.round(25.4 / k), corners: corner4.map(([x, y]) => applyH(inv, x, y)) }
}

// ---- the whole step ----
// img: { data (RGBA), width, height } or a grey { data (1 byte per pixel), width, height, gray: true }.
// opts.papers: keys of PAPERS to try (default all three).
export function scanSheet(img, opts = {}) {
  const keys = opts.papers?.length ? opts.papers : PAPERS.map((p) => p.value)
  const papers = PAPERS.filter((p) => keys.includes(p.value))
  const gray = img.gray ? img : toGray(img)
  const small = shrink(gray, opts.detectSide || 1200)
  const maxSide = Math.max(small.width, small.height)
  const fail = (reason) => ({ ok: false, reason, flags: [] })
  if (opts.corners) return fromCorners(gray, opts.corners, papers[0] || PAPERS[0], fail, !!opts.noGuess) // s19b: corners placed by hand
  let f = null, cands = [], few = true, weak = null
  const cache = {}, toPx = (m) => [m.cx * small.f, m.cy * small.f]
  for (const [pi, pass] of PASSES.entries()) { // strict first: only a photo where nothing fits goes on to the looser tries
    const c = marksOfPass(small, maxSide, pass).strict
    if (c.length < 4) { if (!cands.length) cands = c; continue }
    few = false
    const ff = findSheet(c, papers)
    if (ff && ff.err <= 14 && (pi === 0 || believable(ff, toPx, gray, papers, cache))) { f = ff; cands = c; break } // the strict try is trusted
    if (ff && ff.err <= 14 && !weak) weak = { f: ff, cands: c } // a loose fit nothing confirms: used only if the paper itself cannot be found
    if (!f && pi === 0) { f = ff; cands = c }
  }
  if (!f || f.err > 14) { // no squares to go by: find the sheet itself, the paper on the table
    const fb = paperFallback(gray, papers)
    if (fb && !opts.quick) {
      const flags = ['The black squares were not clear, so the edges of the paper were used to straighten the photo. Check the sheet in the preview.']
      if (fb.found >= 4) flags[0] = `The black squares were not clear. The edges of the paper and ${fb.found} of the 6 squares were used to straighten the photo.`
      if (fb.dpi < 150) flags.push(`The photo is small (about ${fb.dpi} dpi). Bubbles may be hard to read. Take it closer or scan at 200 dpi or more.`)
      return finish(gray, fb.H, fb.P, { flags, found: fb.found, res: fb.res, dpi: fb.dpi, r: 0, dst: fb.dst, noGuess: !!opts.noGuess })
    }
    if (fb) return { ok: true, quick: true, paper: fb.P.value, found: fb.found, residual: 0, dpi: fb.dpi, flags: [] }
    if (weak) { f = weak.f; cands = weak.cands } else
    return fail(few ? 'The black squares at the corners were not found. Hold the paper flat, fill the photo with the whole sheet and use good light.' : 'The six black squares did not line up like an answer sheet. Make sure the whole sheet is in the photo, with all four corners.')
  }
  const { paper: P } = f, flags = []
  const pts = [...f.q, ...f.mids].map((m) => [m.cx * small.f, m.cy * small.f])
  const mm = [[MARK_C, MARK_C], [P.w - MARK_C, MARK_C], [P.w - MARK_C, P.h - MARK_C], [MARK_C, P.h - MARK_C]]
  // exact targets of the middle marks: the one nearer the left edge is the left one
  const H0 = homography(f.q.map((a) => [a.cx * small.f, a.cy * small.f]), mm.slice(0, 4))
  const dst = mm.slice(0, 4)
  for (const m of f.mids) { const [x] = applyH(H0, m.cx * small.f, m.cy * small.f); dst.push([x < P.w / 2 ? MARK_C : P.w - MARK_C, P.h / 2]) }
  const H = homography(pts, dst)
  if (!H) return fail('The photo could not be straightened. Try again with the sheet flat.')
  let res = 0
  pts.forEach((p, i) => { res += dist(applyH(H, p[0], p[1]), dst[i]) })
  res /= pts.length
  const found = pts.length
  if (found < 6) flags.push(`Only ${found} of the 6 black squares were found. The missing ones were guessed.`)
  if (res > 1.2) flags.push(`The marks are off by ${res.toFixed(1)} mm on average. The paper may be bent or the photo skewed.`)
  const pxPerMm = dist(pts[0], pts[1]) / (P.w - 2 * MARK_C)
  const dpi = Math.round(pxPerMm * 25.4)
  if (dpi < 150) flags.push(`The photo is small (about ${dpi} dpi). Bubbles may be hard to read. Take it closer or scan at 200 dpi or more.`)

  if (opts.quick) return { ok: true, quick: true, paper: P.value, found, residual: Math.round(res * 100) / 100, dpi, flags } // s18: a camera frame only needs to know the sheet is there
  return finish(gray, H, P, { flags, found, res, dpi, r: f.r, dst, noGuess: !!opts.noGuess })
}

// Which way up is a straightened sheet when its QR cannot be seen or read (a small or soft photo)? The printed layout tells: the top
// carries the logos, the title, the name and date lines and the first rows of bubbles, the foot only a signature line. Compare the
// dark ink of a band at the top with the same band at the foot. Returns 'no' (upright), 'yes' (upside down) or 'unknown'.
export function inkTurn(g, P) {
  const px = g.pxmm || PX_MM, w = g.width, h = g.height
  const xa = Math.round(14 * px), xb = Math.min(w, Math.round((P.w - 14) * px)), band = Math.round(80 * px), ya = Math.round(14 * px)
  if (xb - xa < 20 || band < 20 || h < 2 * (ya + band)) return 'unknown'
  const bin = darkMask(g, 0.8, 200)
  const count = (y0) => { let n = 0; for (let y = y0; y < y0 + band; y++) for (let x = xa; x < xb; x++) n += bin[y * w + x]; return n }
  const top = count(ya), foot = count(h - ya - band), area = band * (xb - xa)
  if (top + foot < 0.004 * area) return 'unknown' // a blank sheet says nothing
  if (top >= 1.4 * foot) return 'no'
  if (foot >= 1.4 * top) return 'yes'
  return 'unknown'
}

// Everything after the photo is mapped to the sheet: turn, QR, flags. ctx = { flags, found, res, dpi, r, dst }.
function finish(gray, H, P, ctx) {
  const { flags, found, res, dpi, dst } = ctx
  let rect = warpGray(gray, H, P.w, P.h)
  let flipped = false // the sheet was turned half a turn: `H` is turned with it, so it always maps the picture onto the upright sheet
  // upside down? A 180 degree turn fits the six marks just as well, so two things tell: the HEADER (the logos, title, name and date lines
  // are always at the top: the heavy end of the sheet is the top) and the QR code (top right). The header leads; the QR finder squares
  // are only a hint that a stray pattern can fake. When they disagree, the QR text decides (it only reads the right way up); with no
  // readable QR, the header.
  // ctx.noGuess: the sheet is an imported one (another layout, no Katuwang header or QR). The header ink and the QR finder squares
  // are only Katuwang's own layout, so on such a page they can point the wrong way (the bubbles do the turning, see importSheet.js).
  const guess = !ctx.noGuess
  const top = guess ? finderRows(rect, P.w - 34, 8, P.w - 10, 36) : 0, bottom = guess ? finderRows(rect, 10, P.h - 36, 34, P.h - 8) : 0
  let qr = top >= 8 || bottom >= 8
  const fin = top >= 8 && top >= 3 * bottom ? 'no' : bottom >= 8 && bottom >= 3 * top ? 'yes' : 'unknown'
  const ink = guess ? inkTurn(rect, P) : 'unknown'
  let upside = fin, byInk = false
  if (ink !== 'unknown' && ink !== fin) {
    if (fin === 'unknown') { upside = ink; byInk = true }
    else {
      const viaFin = readQr(fin === 'yes' ? rotate180(rect) : rect), viaInk = readQr(ink === 'yes' ? rotate180(rect) : rect)
      if (viaFin.ok && !viaInk.ok) upside = fin; else { upside = ink; byInk = !viaInk.ok }
    }
  }
  if (upside === 'yes') { rect = rotate180(rect); flipped = true }
  // s15b: read the QR text. Whatever was decided, if it cannot be read this way up but reads the other way up, that way is right.
  let code = readQr(rect)
  if (!code.ok) {
    const turned = rotate180(rect), again = readQr(turned)
    if (again.ok) { rect = turned; code = again; flipped = !flipped; upside = flipped ? 'yes' : 'no'; byInk = false }
  } else if (upside === 'unknown') upside = 'no'
  if (code.ok) qr = true
  if (byInk) flags.push('The QR code could not be seen, so the way up was worked out from the printed layout. Check the sheet in the preview.')
  else if (upside === 'unknown' && guess) flags.push('Could not tell if the paper is upside down (no QR code seen).')
  else if (qr && !code.ok) flags.push('The QR code was seen but could not be read. The checker will not know which test or learner this is.')
  if (ctx.r % 2 === 1 || upside === 'yes') flags.push('The paper was sideways or upside down in the photo. It was turned upright.')
  const midL = dst.slice(4).some((d) => d[0] < P.w / 2), midR = dst.slice(4).some((d) => d[0] > P.w / 2)
  const marks = markCenters(P.w, P.h).map(([x, y], i) => ({ x, y, found: i === 2 ? midL : i === 3 ? midR : true }))
  return { ok: true, paper: P.value, paperLabel: P.label, found, residual: Math.round(res * 100) / 100, dpi, upsideDown: upside, qr, flags, marks, rectified: rect, quarterTurns: ctx.r, qrText: code.ok ? code.text : '', qrInfo: code.ok ? code.info : null, qrFixed: code.ok ? code.corrected : 0, H: flipped ? turnH(H, P.w, P.h) : H }
}

// ---- scanner PDFs: pull out the JPEG pictures (the usual way scanners store pages) ----
export function pdfImages(bytes) {
  const txt = new TextDecoder('latin1').decode(bytes)
  const out = []
  const re = /stream\r?\n/g
  let m
  while ((m = re.exec(txt))) {
    const head = txt.slice(Math.max(0, txt.lastIndexOf(' obj', m.index)), m.index)
    if (!/\/DCTDecode/.test(head) || !/\/Subtype\s*\/Image/.test(head) || /\/FlateDecode|\/LZWDecode|\/JPXDecode/.test(head)) continue
    const start = m.index + m[0].length
    let end = txt.indexOf('endstream', start)
    if (end < 0) continue
    while (end > start && (bytes[end - 1] === 10 || bytes[end - 1] === 13)) end--
    if (bytes[start] === 0xff && bytes[start + 1] === 0xd8) out.push(bytes.slice(start, end))
    re.lastIndex = end
  }
  return out
}
