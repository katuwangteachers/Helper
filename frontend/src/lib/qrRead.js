// QR code reader (s15b). Own code, no packages, no network. Reads the QR printed by lib/qr.js (byte mode, versions 1 to 10,
// error correction L or M) from the straightened sheet that scanSheet() gives (6 px per mm, grey, upright).
// Steps: grey crop around the top right -> black/white -> find the 3 finder squares (1:1:3:1:1) -> grid -> format info ->
// unmask -> blocks -> Reed-Solomon repair -> text. Nothing here touches the page, storage or the network.
import { BLOCKS, makeGrid, drawFormat, drawVersion, MASKS, gfMul } from './qr.js'
import { parseQrPayload } from './sheet.js'

// ---- GF(256) tables (polynomial 0x11D, same as the encoder) ----
const EXP = new Uint8Array(512), LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = gfMul(x, 2) }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)
const inv = (a) => EXP[255 - LOG[a]]

// Repair one block (data then error codewords) in place. Returns the number of fixed bytes, or -1 when it cannot be repaired.
export function rsRepair(cw, ecLen) {
  const n = cw.length
  const S = new Array(ecLen).fill(0)
  let clean = true
  for (let i = 0; i < ecLen; i++) {
    let s = 0
    for (let j = 0; j < n; j++) s = mul(s, EXP[i]) ^ cw[j]
    S[i] = s
    if (s) clean = false
  }
  if (clean) return 0
  // Berlekamp-Massey: error locator sigma (lowest degree first)
  let sigma = [1], prev = [1], L = 0, m = 1, b = 1
  for (let k = 0; k < ecLen; k++) {
    let d = S[k]
    for (let i = 1; i <= L; i++) d ^= mul(sigma[i] || 0, S[k - i])
    if (d === 0) { m++; continue }
    const t = sigma.slice()
    const coef = mul(d, inv(b))
    while (sigma.length < prev.length + m) sigma.push(0)
    for (let i = 0; i < prev.length; i++) sigma[i + m] ^= mul(coef, prev[i])
    if (2 * L <= k) { L = k + 1 - L; prev = t; b = d; m = 1 } else m++
  }
  while (sigma.length && sigma[sigma.length - 1] === 0) sigma.pop()
  const errs = sigma.length - 1
  if (errs < 1 || errs * 2 > ecLen) return -1
  // Chien search: position p (from the end) is wrong when sigma(alpha^-p) = 0
  const pos = []
  for (let p = 0; p < n; p++) {
    let v = 0
    for (let i = 0; i < sigma.length; i++) v ^= mul(sigma[i], EXP[(255 - ((p * i) % 255)) % 255])
    if (v === 0) pos.push(p)
  }
  if (pos.length !== errs) return -1
  // Forney: omega = S * sigma mod x^ecLen
  const omega = new Array(ecLen).fill(0)
  for (let i = 0; i < ecLen; i++) for (let j = 0; j < sigma.length && i + j < ecLen; j++) omega[i + j] ^= mul(S[i], sigma[j])
  for (const p of pos) {
    const xInv = EXP[(255 - (p % 255)) % 255]
    let num = 0, xp = 1
    for (let i = 0; i < ecLen; i++) { num ^= mul(omega[i], xp); xp = mul(xp, xInv) }
    let den = 0
    xp = 1
    for (let i = 1; i < sigma.length; i += 2) { den ^= mul(sigma[i], xp); xp = mul(xp, mul(xInv, xInv)) } // formal derivative: odd terms only
    if (!den) return -1
    cw[n - 1 - p] ^= mul(EXP[p % 255], mul(num, inv(den)))
  }
  // check
  for (let i = 0; i < ecLen; i++) {
    let s = 0
    for (let j = 0; j < n; j++) s = mul(s, EXP[i]) ^ cw[j]
    if (s) return -1
  }
  return errs
}

// ---- format information: 15 bits, 32 valid words, up to 3 wrong bits ----
const ECC_OF = { 1: 'L', 0: 'M' }
const FORMATS = []
for (let data = 0; data < 32; data++) {
  let rem = data
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  FORMATS.push({ data, word: ((data << 10) | rem) ^ 0x5412 })
}
const ones = (v) => { let c = 0; while (v) { c += v & 1; v >>>= 1 } return c }
function readFormat(m, size) {
  const bit = (x, y) => (m[y][x] ? 1 : 0)
  let a = 0, b = 0
  const setA = (i, v) => { a |= v << i }, setB = (i, v) => { b |= v << i }
  for (let i = 0; i <= 5; i++) setA(i, bit(8, i))
  setA(6, bit(8, 7)); setA(7, bit(8, 8)); setA(8, bit(7, 8))
  for (let i = 9; i < 15; i++) setA(i, bit(14 - i, 8))
  for (let i = 0; i < 8; i++) setB(i, bit(size - 1 - i, 8))
  for (let i = 8; i < 15; i++) setB(i, bit(8, size - 15 + i))
  let best = null
  for (const f of FORMATS) {
    const d = Math.min(ones(f.word ^ a), ones(f.word ^ b))
    const both = ones(f.word ^ a) + ones(f.word ^ b)
    const score = d * 100 + both
    if (!best || score < best.score) best = { score, d, data: f.data }
  }
  if (!best || best.d > 3) return null
  const ecc = ECC_OF[best.data >>> 3]
  return ecc ? { ecc, mask: best.data & 7 } : null
}

// ---- matrix (rows of true = dark) to text ----
export function decodeQrMatrix(rows) {
  const size = rows.length
  const version = (size - 17) / 4
  if (!Number.isInteger(version) || version < 1 || version > 10) return null
  const fmt = readFormat(rows, size)
  if (!fmt) return null
  const g = makeGrid(version)
  drawFormat(g, 'M', 0) // reserve the same cells the encoder reserved
  drawVersion(g, version)
  // read the modules in the zigzag order, undoing the mask
  const bits = []
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert
        if (g.fn[y][x]) continue
        let v = rows[y][x]
        if (MASKS[fmt.mask](x, y)) v = !v
        bits.push(v ? 1 : 0)
      }
    }
  }
  const words = []
  for (let i = 0; i + 8 <= bits.length; i += 8) { let v = 0; for (let k = 0; k < 8; k++) v = (v << 1) | bits[i + k]; words.push(v) }
  const [ecLen, groups] = BLOCKS[fmt.ecc].v[version - 1]
  const sizes = []
  for (const [count, sz] of groups) for (let i = 0; i < count; i++) sizes.push(sz)
  const blocks = sizes.map(() => [])
  const longest = Math.max(...sizes)
  let at = 0
  for (let i = 0; i < longest; i++) for (let k = 0; k < sizes.length; k++) if (i < sizes[k]) blocks[k].push(words[at++])
  const ec = sizes.map(() => [])
  for (let i = 0; i < ecLen; i++) for (let k = 0; k < sizes.length; k++) ec[k].push(words[at++])
  let fixed = 0
  const data = []
  for (let k = 0; k < sizes.length; k++) {
    const cw = [...blocks[k], ...ec[k]]
    const r = rsRepair(cw, ecLen)
    if (r < 0) return null
    fixed += r
    data.push(...cw.slice(0, sizes[k]))
  }
  // data bits: mode (4), count (8 or 16), bytes
  const take = (pos, n) => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | ((data[(pos + i) >> 3] >> (7 - ((pos + i) & 7))) & 1); return v }
  if (take(0, 4) !== 0b0100) return null
  const cb = version < 10 ? 8 : 16
  const len = take(4, cb)
  if ((4 + cb + len * 8) > data.length * 8) return null
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = take(4 + cb + i * 8, 8)
  let text
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return null }
  return { text, version, ecc: fmt.ecc, mask: fmt.mask, corrected: fixed }
}

// ---- pixels to matrix ----
function otsu(data, n) {
  const hist = new Array(256).fill(0)
  for (let i = 0; i < n; i++) hist[data[i]]++
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let wB = 0, sB = 0, best = 0, thr = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = n - wB; if (!wF) break
    sB += t * hist[t]
    const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2
    if (v > best) { best = v; thr = t }
  }
  return thr
}

// Crop [x0,y0,x1,y1] (pixels) and make a dark/light picture. mode 'otsu' = one threshold, 'local' = against the average around.
function crop(g, x0, y0, x1, y1, mode) {
  const w = x1 - x0, h = y1 - y0, grey = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grey[y * w + x] = g.data[(y0 + y) * g.width + x0 + x]
  const dark = new Uint8Array(w * h)
  if (mode === 'otsu') {
    const t = otsu(grey, w * h)
    for (let i = 0; i < w * h; i++) dark[i] = grey[i] <= t ? 1 : 0
  } else {
    const r = 12, I = new Float64Array((w + 1) * (h + 1))
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += grey[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row } }
    for (let y = 0; y < h; y++) {
      const ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1)
      for (let x = 0; x < w; x++) {
        const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1)
        const mean = (I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya))
        dark[y * w + x] = grey[y * w + x] < mean * 0.9 ? 1 : 0
      }
    }
  }
  return { w, h, dark, grey }
}

// runs of a line: [{ d, len, at }]
function runsOf(get, n) {
  const out = []
  let cur = get(0), len = 1, at = 0
  for (let i = 1; i < n; i++) {
    const v = get(i)
    if (v === cur) len++; else { out.push({ d: cur, len, at }); cur = v; len = 1; at = i }
  }
  out.push({ d: cur, len, at })
  return out
}
const ratioOk = (r) => { // r = 5 runs: dark light dark(3) light dark
  const u = (r[0].len + r[1].len + r[2].len / 3 + r[3].len + r[4].len) / 5
  if (u < 1.5) return 0
  const ok = (n, k) => Math.abs(n - k * u) <= 0.75 * u * (k === 3 ? 1.4 : 1)
  return ok(r[0].len, 1) && ok(r[1].len, 1) && ok(r[2].len, 3) && ok(r[3].len, 1) && ok(r[4].len, 1) ? u : 0
}
// does the 1:1:3:1:1 also hold along the line through (cx, cy)? returns { centre, u } or null
function cross(c, cx, cy, vertical) {
  const n = vertical ? c.h : c.w
  const px = (i) => (vertical ? c.dark[i * c.w + cx] : c.dark[cy * c.w + i])
  const rs = runsOf(px, n), at = vertical ? cy : cx
  for (let i = 0; i + 4 < rs.length; i++) {
    if (!rs[i].d) continue
    const mid = rs[i + 2]
    if (at < mid.at || at >= mid.at + mid.len) continue
    const u = ratioOk(rs.slice(i, i + 5))
    if (u) return { centre: mid.at + mid.len / 2, u }
  }
  return null
}

// finder candidates [{ x, y, u, n }] in crop pixels
function findFinders(c) {
  const hits = []
  for (let y = 0; y < c.h; y++) {
    const rs = runsOf((i) => c.dark[y * c.w + i], c.w)
    for (let i = 0; i + 4 < rs.length; i++) {
      if (!rs[i].d) continue
      const five = rs.slice(i, i + 5)
      if (!ratioOk(five)) continue
      const cx = Math.round(five[2].at + five[2].len / 2 - 0.5)
      const v = cross(c, cx, y, true)
      if (!v) continue
      const h = cross(c, cx, Math.round(v.centre - 0.5), false)
      if (!h) continue
      hits.push({ x: h.centre, y: v.centre, u: (v.u + h.u) / 2 })
    }
  }
  const groups = []
  for (const p of hits) {
    const g = groups.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 3.5 * Math.max(p.u, q.u))
    if (g) { g.x = (g.x * g.n + p.x) / (g.n + 1); g.y = (g.y * g.n + p.y) / (g.n + 1); g.u = (g.u * g.n + p.u) / (g.n + 1); g.n++ } else groups.push({ ...p, n: 1 })
  }
  return groups.filter((q) => q.n >= 2).sort((a, b) => b.n - a.n).slice(0, 8)
}

// best triple that looks like the three corners of a QR: [top-left, top-right, bottom-left]
function pickTriple(f) {
  let best = null
  for (let a = 0; a < f.length; a++) for (let b = 0; b < f.length; b++) for (let c = 0; c < f.length; c++) {
    if (b >= c || a === b || a === c) continue // a is the corner, b and c the ends
    const A = f[a], B = f[b], C = f[c]
    const d1 = Math.hypot(B.x - A.x, B.y - A.y), d2 = Math.hypot(C.x - A.x, C.y - A.y), d3 = Math.hypot(C.x - B.x, C.y - B.y)
    const us = [A.u, B.u, C.u], ur = Math.max(...us) / Math.min(...us)
    if (ur > 1.6 || Math.abs(d1 - d2) > 0.25 * Math.max(d1, d2)) continue
    const rightAngle = Math.abs(d1 * d1 + d2 * d2 - d3 * d3) / (d3 * d3)
    if (rightAngle > 0.2) continue
    const score = rightAngle + Math.abs(d1 - d2) / Math.max(d1, d2) + (ur - 1)
    if (!best || score < best.score) best = { score, A, B, C }
  }
  if (!best) return null
  const { A, B, C } = best
  const cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)
  return cr > 0 ? [A, B, C] : [A, C, B]
}

// Sample the grid from the three finder centres (affine, enough on a sheet that is already straightened).
function sampleGrid(c, tl, tr, bl, dim, du = 1, shift = [0, 0]) {
  const span = dim - 7
  const vx = [(tr.x - tl.x) / span * du, (tr.y - tl.y) / span * du], vy = [(bl.x - tl.x) / span * du, (bl.y - tl.y) / span * du]
  const u = Math.hypot(vx[0], vx[1]), rad = Math.max(0, Math.round(u / 4))
  const rows = []
  for (let r = 0; r < dim; r++) {
    const row = []
    for (let k = 0; k < dim; k++) {
      const px = tl.x + (k - 3) * vx[0] + (r - 3) * vy[0] + shift[0], py = tl.y + (k - 3) * vx[1] + (r - 3) * vy[1] + shift[1] // finder centre is at 3.5, module k centre at k + 0.5
      let sum = 0, n = 0
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const x = Math.round(px - 0.5) + dx, y = Math.round(py - 0.5) + dy
        if (x < 0 || y < 0 || x >= c.w || y >= c.h) continue
        sum += c.dark[y * c.w + x]; n++
      }
      row.push(n ? sum / n > 0.5 : false)
    }
    rows.push(row)
  }
  return rows
}

// Try to read the QR inside a crop. Returns { text, ... } or null.
function readCrop(c) {
  const f = findFinders(c)
  if (f.length < 3) return null
  const t = pickTriple(f)
  if (!t) return null
  const [tl, tr, bl] = t
  const u = (tl.u + tr.u + bl.u) / 3
  const sideA = Math.hypot(tr.x - tl.x, tr.y - tl.y), sideB = Math.hypot(bl.x - tl.x, bl.y - tl.y)
  const dimGuess = (sideA + sideB) / 2 / u + 7
  const near = []
  for (let v = 1; v <= 10; v++) near.push([Math.abs(v * 4 + 17 - dimGuess), v * 4 + 17])
  near.sort((a, b) => a[0] - b[0])
  // try the nearest sizes; small shifts and scale changes cover a slightly bent grid
  const tries = [[1, 0, 0], [1, 0.4, 0.4], [1, -0.4, -0.4], [1, 0.4, -0.4], [1, -0.4, 0.4], [1.01, 0, 0], [0.99, 0, 0]]
  for (const [, dim] of near.slice(0, 2)) {
    for (const [du, sx, sy] of tries) {
      const rows = sampleGrid(c, tl, tr, bl, dim, du, [sx, sy])
      const got = decodeQrMatrix(rows)
      if (got) return { ...got, module: Math.round(u * 100) / 100 }
    }
  }
  return null
}

// g: { data (grey, 1 byte per pixel), width, height, pxmm }. box: [x0, y0, x1, y1] in mm (default: the top right corner of a sheet).
// Returns { ok: true, text, version, ecc, corrected, info } or { ok: false, reason }.
export function readQr(g, box) {
  const px = g.pxmm || 6
  const W = g.width / px
  const [bx0, by0, bx1, by1] = box || [W - 40, 7, W - 12, 40]
  const x0 = Math.max(0, Math.floor(bx0 * px)), y0 = Math.max(0, Math.floor(by0 * px)), x1 = Math.min(g.width, Math.ceil(bx1 * px)), y1 = Math.min(g.height, Math.ceil(by1 * px))
  if (x1 - x0 < 30 || y1 - y0 < 30) return { ok: false, reason: 'No room for a QR code here.' }
  for (const mode of ['otsu', 'local']) {
    const got = readCrop(crop(g, x0, y0, x1, y1, mode))
    if (got) return { ok: true, ...got, info: parseQrPayload(got.text) }
  }
  return { ok: false, reason: 'The QR code at the top right could not be read.' }
}
