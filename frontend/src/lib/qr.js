// QR code encoder (s13). Byte mode, versions 1 to 10, error correction L or M. No packages, no network.
// qrMatrix(text) gives rows of true (dark) and false (light). qrRects() merges dark modules into horizontal runs
// so a QR can be drawn with plain rect items (lib/sheet.js) in the preview, the PDF and the Word picture.

// [error-correction codewords per block, [[blocks, data codewords per block], ...]] for versions 1 to 10.
export const BLOCKS = {
  L: { fmt: 1, v: [[7, [[1, 19]]], [10, [[1, 34]]], [15, [[1, 55]]], [20, [[1, 80]]], [26, [[1, 108]]], [18, [[2, 68]]], [20, [[2, 78]]], [24, [[2, 97]]], [30, [[2, 116]]], [18, [[2, 68], [2, 69]]]] },
  M: { fmt: 0, v: [[10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]], [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]]] },
}
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]
export const QR_MAX_VERSION = 10

const dataCodewords = (ecc, version) => BLOCKS[ecc].v[version - 1][1].reduce((n, [c, d]) => n + c * d, 0)

// ---- Reed-Solomon over GF(256), polynomial 0x11D ----
export const gfMul = (x, y) => {
  let z = 0
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x }
  return z
}
function rsDivisor(deg) {
  const r = new Array(deg).fill(0)
  r[deg - 1] = 1
  let root = 1
  for (let i = 0; i < deg; i++) {
    for (let j = 0; j < deg; j++) { r[j] = gfMul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1] }
    root = gfMul(root, 2)
  }
  return r
}
function rsRemainder(data, div) {
  const r = new Array(div.length).fill(0)
  for (const b of data) {
    const f = b ^ r.shift()
    r.push(0)
    div.forEach((c, i) => { r[i] ^= gfMul(c, f) })
  }
  return r
}

// ---- data to codewords ----
function utf8(text) { return Array.from(new TextEncoder().encode(String(text ?? ''))) }

function pickVersion(len, ecc) {
  for (let v = 1; v <= QR_MAX_VERSION; v++) {
    const countBits = v < 10 ? 8 : 16
    if (4 + countBits + len * 8 <= dataCodewords(ecc, v) * 8) return v
  }
  return 0
}

function makeCodewords(bytes, version, ecc) {
  const bits = []
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1) }
  put(0b0100, 4)
  put(bytes.length, version < 10 ? 8 : 16)
  for (const b of bytes) put(b, 8)
  const cap = dataCodewords(ecc, version) * 8
  put(0, Math.min(4, cap - bits.length))
  while (bits.length % 8) bits.push(0)
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8)
  const data = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))

  // split into blocks, add error correction, interleave
  const [ecLen, groups] = BLOCKS[ecc].v[version - 1]
  const div = rsDivisor(ecLen)
  const blocks = []
  let at = 0
  for (const [count, size] of groups) {
    for (let i = 0; i < count; i++) {
      const d = data.slice(at, at + size)
      at += size
      blocks.push({ d, e: rsRemainder(d, div) })
    }
  }
  const out = []
  const longest = Math.max(...blocks.map((b) => b.d.length))
  for (let i = 0; i < longest; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i])
  for (let i = 0; i < ecLen; i++) for (const b of blocks) out.push(b.e[i])
  return out
}

// ---- the matrix ----
const bit = (x, i) => ((x >>> i) & 1) !== 0

export function makeGrid(version) {
  const size = version * 4 + 17
  const m = Array.from({ length: size }, () => new Array(size).fill(false))
  const fn = Array.from({ length: size }, () => new Array(size).fill(false))
  const set = (x, y, dark) => { m[y][x] = dark; fn[y][x] = true }
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4)
    }
  }
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4)
  const al = ALIGN[version - 1]
  for (let i = 0; i < al.length; i++) for (let j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }
  return { size, m, fn, set }
}

export function drawFormat(g, ecc, mask) {
  const { size, set } = g
  const data = (BLOCKS[ecc].fmt << 3) | mask
  let rem = data
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  const bits = ((data << 10) | rem) ^ 0x5412
  for (let i = 0; i <= 5; i++) set(8, i, bit(bits, i))
  set(8, 7, bit(bits, 6)); set(8, 8, bit(bits, 7)); set(7, 8, bit(bits, 8))
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(bits, i))
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(bits, i))
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(bits, i))
  set(8, size - 8, true)
}

export function drawVersion(g, version) {
  if (version < 7) return
  let rem = version
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  const bits = (version << 12) | rem
  for (let i = 0; i < 18; i++) {
    const a = g.size - 11 + (i % 3), b = Math.floor(i / 3)
    g.set(a, b, bit(bits, i)); g.set(b, a, bit(bits, i))
  }
}

function drawCodewords(g, data) {
  const { size, m, fn } = g
  let i = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? size - 1 - vert : vert
        if (!fn[y][x] && i < data.length * 8) { m[y][x] = bit(data[i >>> 3], 7 - (i & 7)); i++ }
      }
    }
  }
}

export const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]
function applyMask(g, mask) {
  for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) if (!g.fn[y][x] && MASKS[mask](x, y)) g.m[y][x] = !g.m[y][x]
}

// Standard penalty score (runs, 2 x 2 blocks, finder-like patterns, dark balance). Lower is better.
function penalty(m) {
  const n = m.length
  let p = 0
  const line = (get) => {
    for (let a = 0; a < n; a++) {
      let run = 1
      for (let b = 1; b <= n; b++) {
        if (b < n && get(a, b) === get(a, b - 1)) run++
        else { if (run >= 5) p += 3 + (run - 5); run = 1 }
      }
      let s = ''
      for (let b = 0; b < n; b++) s += get(a, b) ? '1' : '0'
      for (const pat of ['10111010000', '00001011101']) { let k = -1; while ((k = s.indexOf(pat, k + 1)) !== -1) p += 40 }
    }
  }
  line((a, b) => m[a][b]); line((a, b) => m[b][a])
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3
  let dark = 0
  for (const r of m) for (const c of r) if (c) dark++
  p += 10 * Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5)
  return p
}

// text -> { version, size, mask, rows } or null when it does not fit (version 10 holds 213 bytes at M, 271 at L).
// `mask` (0 to 7) forces a mask pattern; leave it out to take the best one.
export function qrMatrix(text, { ecc = 'M', mask = -1 } = {}) {
  const bytes = utf8(text)
  const level = BLOCKS[ecc] ? ecc : 'M'
  const version = pickVersion(bytes.length, level)
  if (!version) return null
  const words = makeCodewords(bytes, version, level)
  let best = null
  for (let k = mask >= 0 ? mask : 0; k < (mask >= 0 ? mask + 1 : 8); k++) {
    const g = makeGrid(version)
    drawFormat(g, level, 0) // reserve the format and version areas first, so no data goes in them
    drawVersion(g, version)
    drawCodewords(g, words)
    applyMask(g, k)
    drawFormat(g, level, k)
    drawVersion(g, version)
    const score = mask >= 0 ? 0 : penalty(g.m)
    if (!best || score < best.score) best = { score, mask: k, g }
  }
  return { version, size: best.g.size, mask: best.mask, rows: best.g.m }
}

// Dark modules as horizontal runs [{ x, y, w }] in module units.
export function qrRuns(matrix) {
  const out = []
  matrix.rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) { x++; continue }
      let w = 1
      while (x + w < row.length && row[x + w]) w++
      out.push({ x, y, w })
      x += w
    }
  })
  return out
}
