import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { buildSheet, DEFAULT_PRINT, PAPERS } from '../lib/sheet.js'
import { scanSheet, homography, applyH, invert3, markCenters, pdfImages, PX_MM } from '../lib/scan.js'

// ---- a pretend photo: draw the sheet's rects, circles and lines through a perspective, add shadow and noise ----
function photo(sheet, quadPx, iw, ih, { shade = 0.3, noise = 6, seed = 3, skipMid = false, bg = 95 } = {}) {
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

const school = { schoolName: 'Sta. Ines IHS', schoolYear: '2026-2027' }
const makeSheet = (paper = 'a4', opts = {}) => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 'test_abc123xyz'; t.title = 'Quiz'
  t.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 10 }]
  return buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, paper, ...opts } })
}
// quad of the sheet corners (TL, TR, BR, BL) in a 1300 x 1700 picture; `turn` = quarter turns
// about A4 shape with some perspective, in a 1950 x 2550 picture (about 160 dpi, like a modest phone photo)
const IW = 1950, IH = 2550
const QUAD = [[315, 240], [1635, 300], [1575, 2100], [240, 2040]]
// the same sheet laid on its side: n quarter turns of the picture (the picture itself becomes 2550 x 1950 when n is odd)
const turned = (quad, n) => { let q = quad, w = IW, h = IH; for (let k = 0; k < n; k++) { q = q.map(([x, y]) => [h - y, x]); [w, h] = [h, w] } return { q, w, h } }

// does every bubble ring show as dark in the straightened sheet?
function ringsDark(sheet, r) {
  let ok = 0, all = 0
  for (const b of sheet.pages[0].bubbles) {
    all++
    let dark = false
    for (let a = 0; a < 8 && !dark; a++) {
      const x = Math.round((b.x + b.r * Math.cos(a)) * PX_MM), y = Math.round((b.y + b.r * Math.sin(a)) * PX_MM)
      let m = 255
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m = Math.min(m, r.data[(y + dy) * r.width + x + dx])
      if (m < 120) dark = true
    }
    if (dark) ok++
  }
  return ok / all
}

test('homography maps points both ways', () => {
  const H = homography([[0, 0], [100, 0], [100, 200], [0, 200]], [[10, 20], [300, 10], [320, 400], [0, 380]])
  const [x, y] = applyH(H, 100, 200)
  assert.ok(Math.abs(x - 320) < 1e-6 && Math.abs(y - 400) < 1e-6)
  const [a, b] = applyH(invert3(H), x, y)
  assert.ok(Math.abs(a - 100) < 1e-6 && Math.abs(b - 200) < 1e-6)
})

test('mark centres match the marks drawn by sheet.js', () => {
  for (const P of PAPERS) {
    const sh = makeSheet(P.value)
    const drawn = sh.pages[0].els.filter((e) => e.mark).map((e) => [e.x + e.w / 2, e.y + e.h / 2]).sort((a, b) => a[1] - b[1] || a[0] - b[0])
    const want = [...markCenters(P.w, P.h)].sort((a, b) => a[1] - b[1] || a[0] - b[0])
    assert.deepEqual(drawn.map((d) => d.map((v) => Math.round(v * 100) / 100)), want.map((d) => d.map((v) => Math.round(v * 100) / 100)))
  }
})

test('a tilted A4 photo with shadow and noise is found, straightened and lines up with the bubbles', () => {
  const sh = makeSheet('a4')
  const r = scanSheet(photo(sh, QUAD, IW, IH))
  assert.equal(r.ok, true, r.reason)
  assert.equal(r.paper, 'a4')
  assert.equal(r.found, 6)
  assert.ok(r.residual < 0.8, `residual ${r.residual}`)
  assert.equal(r.upsideDown, 'no')
  assert.equal(r.flags.length, 0, r.flags.join('|'))
  assert.ok(ringsDark(sh, r.rectified) > 0.97, 'bubbles line up')
})

test('a sideways photo is turned upright (both ways)', () => {
  const sh = makeSheet('a4')
  for (const n of [1, 3]) {
    const T = turned(QUAD, n)
    const r = scanSheet(photo(sh, T.q, T.w, T.h))
    assert.equal(r.ok, true, r.reason)
    assert.notEqual(r.upsideDown, 'unknown')
    assert.ok(r.flags.some((f) => /sideways or upside down/.test(f)))
    assert.ok(ringsDark(sh, r.rectified) > 0.97)
  }
})

test('an upside-down paper is turned upright using its QR code', () => {
  const sh = makeSheet('a4')
  const T = turned(QUAD, 2)
  const r = scanSheet(photo(sh, T.q, T.w, T.h))
  assert.equal(r.ok, true, r.reason)
  assert.notEqual(r.upsideDown, 'unknown')
  assert.ok(r.flags.some((f) => /sideways or upside down/.test(f)))
  assert.ok(ringsDark(sh, r.rectified) > 0.97)
})

test('Letter and Long are told apart from A4', () => {
  for (const key of ['letter', 'long']) {
    const sh = makeSheet(key)
    const P = PAPERS.find((p) => p.value === key)
    const q = [[300, 230], [300 + 1320, 230], [300 + 1320, 230 + 1320 * P.h / P.w], [300, 230 + 1320 * P.h / P.w]]
    const r = scanSheet(photo(sh, q, IW, IH))
    assert.equal(r.ok, true, r.reason)
    assert.equal(r.paper, key)
    assert.ok(ringsDark(sh, r.rectified) > 0.97)
  }
})

test('with the two middle marks missing it still works and says so', () => {
  const sh = makeSheet('a4')
  const r = scanSheet(photo(sh, QUAD, IW, IH, { skipMid: true }))
  assert.equal(r.ok, true, r.reason)
  assert.equal(r.found, 4)
  assert.ok(r.flags.some((f) => /Only 4 of the 6/.test(f)))
  assert.ok(ringsDark(sh, r.rectified) > 0.9)
})

test('without a QR code the way up is worked out from the printed layout, and the flag says so', () => {
  const sh = makeSheet('a4', { qr: false })
  const r = scanSheet(photo(sh, QUAD, IW, IH))
  assert.equal(r.ok, true, r.reason)
  assert.equal(r.upsideDown, 'no') // heavy top, light foot: upright (it used to answer 'unknown' and leave a half turn to chance)
  assert.ok(r.flags.some((f) => /printed layout/.test(f)))
})

test('a picture with no sheet in it gives a plain message', () => {
  const g = { data: new Uint8ClampedArray(800 * 600).fill(180), width: 800, height: 600, gray: true }
  const r = scanSheet(g)
  assert.equal(r.ok, false)
  assert.match(r.reason, /black squares/)
})

test('a scanner PDF gives its JPEG pictures back', () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 0xff, 0xd9])
  const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0))
  const parts = [enc('%PDF-1.4\n1 0 obj\n<< /Type /XObject /Subtype /Image /Filter /DCTDecode /Length 11 >>\nstream\n'), jpg, enc('\nendstream\nendobj\n2 0 obj\n<< /Subtype /Image /Filter /FlateDecode >>\nstream\nabc\nendstream\nendobj\n')]
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  const got = pdfImages(all)
  assert.equal(got.length, 1)
  assert.deepEqual([...got[0]], [...jpg])
})

// A photo in dim light: the printed squares come out light grey and soft, not black (a hard dark-only cut-off lost them all).
test('grey, blurred squares in a dim photo are still found, by themselves and by the corner helper', async () => {
  const { detectCorners } = await import('../lib/scan.js')
  const { emptyTest, emptyPart } = await import('../lib/tests.js')
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'; t.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 20 }]
  const sh0 = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT } }), pg = sh0.pages[0], els = [...pg.els]
  for (const b of pg.bubbles) if ((b.n * 7 + b.tag.charCodeAt(0)) % 4 === 0) els.push({ t: 'circle', x: b.x, y: b.y, r: b.r, fill: '#111', stroke: '#111', sw: 0.3 }) // shaded answers
  const sh = { w: sh0.w, h: sh0.h, pages: [{ ...pg, els }] }
  const dimmed = (g, lo, gain, blur) => {
    const { data, width: w, height: h } = g; let a = Float32Array.from(data, (v) => lo + v * gain)
    for (let p = 0; p < blur; p++) { const b = new Float32Array(a.length); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += a[(y + j) * w + x + i]; b[y * w + x] = s / 9 } a = b }
    return { ...g, data: Uint8ClampedArray.from(a) }
  }
  for (const quad of [[[420, 330], [1090, 350], [1070, 1560], [400, 1540]], [[380, 420], [1060, 300], [1110, 1520], [430, 1620]]]) {
    const g = dimmed(photo(sh, quad, 1500, 2000, { shade: 0.35, noise: 5, bg: 60 }), 150, 0.29, 2)
    const d = detectCorners(g), r = scanSheet(g)
    assert.equal(d.ok, true); assert.ok(d.found >= 3)
    assert.equal(r.ok, true, r.reason); assert.ok(r.found >= 5)
  }
})

// No usable squares at all (faded, covered, cut off): the paper on the table is found and the photo is straightened by its edges.
test('a photo with no squares is straightened by the edges of the paper', async () => {
  const { detectCorners, paperFallback } = await import('../lib/scan.js')
  const { emptyTest, emptyPart } = await import('../lib/tests.js')
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'; t.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 20 }]
  const sh0 = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT } }), pg = sh0.pages[0]
  const sh = { w: sh0.w, h: sh0.h, pages: [{ ...pg, els: pg.els.filter((e) => !e.mark) }] } // the six squares are gone
  const quad = [[250, 250], [1250, 200], [1290, 1650], [290, 1700]] // an A4-shaped page filling half the photo, leaning
  const g = photo(sh, quad, 1500, 2000, { shade: 0.3, noise: 5, bg: 50 })
  const Hm = homography([[0, 0], [sh.w, 0], [sh.w, sh.h], [0, sh.h]], quad)
  const d = detectCorners(g)
  assert.equal(d.ok, true); assert.equal(d.byPaper, true); assert.equal(d.paper, 'a4')
  const mc = markCenters(sh.w, sh.h), want = [mc[0], mc[1], mc[5], mc[4]].map(([x, y]) => applyH(Hm, x, y)) // top left, top right, bottom right, bottom left
  const pxMm = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) / sh.w
  d.corners.forEach((c, i) => assert.ok(Math.hypot(c[0] - want[i][0], c[1] - want[i][1]) / pxMm < 4, `corner ${i + 1} is ${(Math.hypot(c[0] - want[i][0], c[1] - want[i][1]) / pxMm).toFixed(1)} mm off`))
  const r = scanSheet(g)
  assert.equal(r.ok, true, r.reason)
  assert.ok(r.flags.some((f) => /edges of the paper/.test(f)))
  assert.equal(r.rectified.width, Math.round(sh.w * PX_MM))
  assert.ok(ringsDark(sh, r.rectified) > 0.85, 'the straightened sheet has its bubbles where they belong')
})
