import test from 'node:test'
import assert from 'node:assert/strict'
import { scanSheet, homography, invert3, applyH, MARK_C } from '../lib/scan.js'
import { buildSheet, DEFAULT_PRINT } from '../lib/sheet.js'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { photo, school, IW, IH, QUAD, turned } from './scanFx.js'

const t = { ...emptyTest(), title: 'Quiz', parts: [{ ...emptyPart('mc'), count: 20, choices: 4 }] }
const sheet = () => buildSheet({ school, test: t, opts: DEFAULT_PRINT })
// where the four corner squares are in a photo whose paper corners are `quad` (mm 0..210 x 0..297)
const marksIn = (quad) => {
  const inv = invert3(homography(quad, [[0, 0], [210, 0], [210, 297], [0, 297]]))
  return [[MARK_C, MARK_C], [210 - MARK_C, MARK_C], [210 - MARK_C, 297 - MARK_C], [MARK_C, 297 - MARK_C]].map(([x, y]) => applyH(inv, x, y))
}
const jitter = (pts, d) => pts.map(([x, y], i) => [x + (i % 2 ? d : -d), y + (i < 2 ? d : -d)])

test('corners placed by hand straighten the sheet and read its QR', () => {
  const img = photo(sheet(), QUAD, IW, IH)
  const auto = scanSheet(img)
  const hand = scanSheet(img, { corners: jitter(marksIn(QUAD), 4), papers: ['a4'] })
  assert.ok(hand.ok); assert.equal(hand.found, 4); assert.equal(hand.paper, 'a4')
  assert.equal(hand.qrText, auto.qrText); assert.ok(hand.flags.some((f) => /by hand/.test(f)))
  assert.equal(hand.rectified.width, auto.rectified.width)
  // the middle squares sit where they should after straightening (guessed, so a little off is fine)
  assert.ok(hand.marks[2].found === false && hand.marks[3].found === false)
})

test('corners in any starting order and a sideways or upside down photo still end upright', () => {
  const base = marksIn(QUAD)
  for (const start of [1, 2]) { // same clockwise order, other starting corner
    const q = [0, 1, 2, 3].map((i) => base[(i + start) % 4])
    const r = scanSheet(photo(sheet(), QUAD, IW, IH), { corners: q })
    assert.ok(r.ok, `start ${start}`); assert.ok(r.qrText, `qr ${start}`)
  }
  for (const n of [1, 3]) {
    const { q, w, h } = turned(QUAD, n)
    const r = scanSheet(photo(sheet(), QUAD, IW, IH, {}), { corners: marksIn(QUAD) })
    assert.ok(r.ok)
    const sideways = scanSheet({ ...photo(sheet(), q, w, h) }, { corners: marksIn(q) })
    assert.ok(sideways.ok, `turn ${n}`); assert.ok(sideways.qrText, `qr turn ${n}`)
  }
})

test('bad corners say so in plain words', () => {
  const img = photo(sheet(), QUAD, IW, IH)
  assert.match(scanSheet(img, { corners: [[1, 1], [2, 2]] }).reason, /four corner/)
  const flat = scanSheet(img, { corners: [[100, 100], [200, 100], [300, 100], [400, 100]] })
  assert.equal(flat.ok, false); assert.match(flat.reason, /could not be straightened/)
})

// ---- s19c: the dialog finds the squares by itself, turns the sheet upright and shows it flat ----
import { detectCorners, previewSheet, orderCorners, toGray, inkTurn } from '../lib/scan.js'
import { PAPERS } from '../lib/sheet.js'
const A4 = PAPERS.find((p) => p.value === 'a4')
const near = (got, want, tol) => got.every(([x, y]) => want.some(([a, b]) => Math.hypot(x - a, y - b) <= tol))

test('detectCorners finds the four squares, also on a sideways or upside down photo', () => {
  for (const n of [0, 1, 2, 3]) {
    const { q, w, h } = turned(QUAD, n)
    const d = detectCorners(photo(sheet(), q, w, h), { papers: ['a4'] })
    assert.ok(d.ok, `turn ${n}`); assert.equal(d.found, 4); assert.equal(d.guessed, false)
    assert.ok(near(d.corners, marksIn(q), 6), `place ${n}`)
    assert.ok(d.cands.length >= 4)
  }
})

test('detectCorners copes with a black smudge beside a corner and with one missing square', () => {
  const img = photo(sheet(), QUAD, IW, IH)
  const m = marksIn(QUAD)
  const smudge = { ...img, data: Uint8ClampedArray.from(img.data) }
  for (let y = -70; y < 70; y++) for (let x = -20; x < 90; x++) smudge.data[Math.round(m[1][1] + 60 + y) * IW + Math.round(m[1][0] - 150 + x)] = 20 // a big blot near corner 2
  const d = detectCorners(smudge, { papers: ['a4'] })
  assert.ok(d.ok && near(d.corners, m, 8))
  const lost = { ...img, data: Uint8ClampedArray.from(img.data) }
  for (let y = -40; y < 40; y++) for (let x = -40; x < 40; x++) lost.data[Math.round(m[3][1] + y) * IW + Math.round(m[3][0] + x)] = 238 // wipe the bottom left square
  const t = detectCorners(lost, { papers: ['a4'] })
  assert.ok(t.ok); assert.equal(t.found, 3); assert.equal(t.guessed, true)
  assert.ok(near(t.corners, m, 40))
})

test('detectCorners says so when there is nothing to find', () => {
  const blank = { data: new Uint8ClampedArray(800 * 600).fill(200), width: 800, height: 600, gray: true }
  const d = detectCorners(blank, { papers: ['a4'] })
  assert.equal(d.ok, false); assert.ok(d.reason)
})

test('previewSheet gives the sheet flat and upright whatever way the photo was turned', () => {
  const ref = previewSheet(photo(sheet(), QUAD, IW, IH), marksIn(QUAD), A4)
  assert.ok(ref.ok); assert.equal(ref.rect.width, Math.round(210 * 3)); assert.equal(ref.rect.height, Math.round(297 * 3))
  for (const n of [1, 2, 3]) {
    const { q, w, h } = turned(QUAD, n)
    const p = previewSheet(photo(sheet(), q, w, h), marksIn(q), A4)
    assert.ok(p.ok && p.turned, `turn ${n}`)
    let diff = 0
    for (let i = 0; i < ref.rect.data.length; i += 7) diff += Math.abs(ref.rect.data[i] - p.rect.data[i])
    assert.ok(diff / (ref.rect.data.length / 7) < 22, `upright ${n}: ${diff / (ref.rect.data.length / 7)}`)
  }
  assert.equal(previewSheet(photo(sheet(), QUAD, IW, IH), [[1, 1], [2, 2]], A4).ok, false)
})

test('orderCorners goes round and puts the short side first', () => {
  const o = orderCorners([[300, 300], [100, 100], [300, 100], [100, 300]].map(([x, y]) => [x * 1, y * 1.4]), A4)
  assert.equal(o.p.length, 4)
  assert.ok(Math.hypot(o.p[0][0] - o.p[1][0], o.p[0][1] - o.p[1][1]) < Math.hypot(o.p[0][0] - o.p[3][0], o.p[0][1] - o.p[3][1]))
})

// A phone camera "watermark" adds a white strip under the picture with small dark text (logo, lens, ISO). The paper reaches
// the strip, and the text is further out than the real squares: it must not be taken for the bottom corners.
test('detectCorners ignores watermark text in a white strip under the photo', () => {
  const extra = 220, ih = IH + extra
  const img = photo(sheet(), QUAD, IW, ih)
  for (let y = IH; y < ih; y++) img.data.fill(250, y * IW, (y + 1) * IW) // the strip
  const dots = [[60, 60], [90, 60], [120, 62], [1500, 60], [1530, 60], [1560, 62], [1590, 60], [1620, 60], [1650, 62]]
  for (const [x, y] of dots) for (let dy = 0; dy < 16; dy++) for (let dx = 0; dx < 18; dx++) img.data[(IH + y + dy) * IW + x + dx] = 30 // text-like blobs
  const d = detectCorners(img, { papers: ['a4'] })
  assert.ok(d.ok); assert.equal(d.found, 4); assert.ok(!d.guessed)
  const want = marksIn(QUAD)
  d.corners.forEach(([x, y], i) => assert.ok(Math.hypot(x - want[i][0], y - want[i][1]) < 20, `corner ${i}: ${x | 0},${y | 0} want ${want[i][0] | 0},${want[i][1] | 0}`))
})

// The red camera logo of a phone watermark is a solid blob about the size of a registration square, and sits further out than the
// bottom squares. Size alone cannot tell it from a square: the middle squares must decide.
test('detectCorners is not fooled by solid mark-sized blobs beyond the sheet (watermark logo, dark knot)', () => {
  const ih = IH + 220
  const img = photo(sheet(), QUAD, IW, ih)
  for (let y = IH; y < ih; y++) img.data.fill(250, y * IW, (y + 1) * IW)
  const blob = (x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) img.data[(y + j) * IW + x + i] = 60 }
  blob(60, IH + 70, 42, 26) // the logo, bottom left
  for (let k = 0; k < 8; k++) blob(1450 + k * 60, IH + 70, 22, 22) // text, bottom right
  blob(1800, 40, 36, 36) // a knot in the wood, top right
  const d = detectCorners(img, { papers: ['a4'] })
  assert.ok(d.ok); assert.equal(d.found, 4); assert.ok(!d.guessed)
  const want = marksIn(QUAD)
  d.corners.forEach(([x, y], i) => assert.ok(Math.hypot(x - want[i][0], y - want[i][1]) < 20, `corner ${i}`))
  const r = scanSheet(img, { papers: ['a4'] })
  assert.ok(r.ok); assert.equal(r.found, 6)
})

// The corner dialog hands detectCorners the grey picture it made with toGray(). That must be taken as grey already: it was once
// "greyed" a second time (one byte per pixel read as RGBA), so the squares were looked for in a scrambled picture and the handles
// landed in a cluster.
test('detectCorners on a toGray() picture finds the same corners as on the colour picture', () => {
  const g = photo(sheet(), QUAD, IW, IH), rgba = new Uint8ClampedArray(IW * IH * 4)
  for (let i = 0, j = 0; i < g.data.length; i++, j += 4) { rgba[j] = rgba[j + 1] = rgba[j + 2] = g.data[i]; rgba[j + 3] = 255 }
  const colour = { data: rgba, width: IW, height: IH }
  const a = detectCorners(colour, { papers: ['a4'] }), b = detectCorners(toGray(colour), { papers: ['a4'] })
  assert.ok(a.ok && b.ok); assert.ok(!b.guessed)
  b.corners.forEach(([x, y], i) => assert.ok(Math.hypot(x - a.corners[i][0], y - a.corners[i][1]) < 3, `corner ${i}`))
  const want = marksIn(QUAD)
  b.corners.forEach(([x, y], i) => assert.ok(Math.hypot(x - want[i][0], y - want[i][1]) < 20, `corner ${i} on the square`))
  assert.equal(toGray(colour).gray, true)
})

// A small or soft photo gives no readable QR code, and a sheet turned half a turn fits the six squares just as well as an upright one.
// The printed layout (heavy top, light foot) must then tell which way up the sheet is, so it is always read upright.
test('without a QR code the sheet is still turned upright, from the printed layout', () => {
  const s = sheet()
  s.pages[0].els = s.pages[0].els.filter((e) => !e.qr) // no QR to see or read
  const A4 = PAPERS.find((p) => p.value === 'a4')
  const upright = scanSheet(photo(s, QUAD, IW, IH), { papers: ['a4'] })
  const turned = scanSheet(photo(s, [QUAD[2], QUAD[3], QUAD[0], QUAD[1]], IW, IH), { papers: ['a4'] }) // the sheet photographed upside down
  for (const [name, r] of [['upright', upright], ['upside down', turned]]) {
    assert.ok(r.ok, name); assert.equal(r.found, 6, name)
    assert.equal(inkTurn(r.rectified, A4), 'no', `${name}: the result is upright`)
    assert.ok(!r.flags.some((f) => /Could not tell/.test(f)), name)
  }
  assert.equal(turned.upsideDown, 'yes'); assert.ok(turned.flags.some((f) => /turned upright/.test(f)))
  // the dialog's small preview follows the same rule
  const d = detectCorners(photo(s, [QUAD[2], QUAD[3], QUAD[0], QUAD[1]], IW, IH), { papers: ['a4'] })
  const pv = previewSheet(photo(s, [QUAD[2], QUAD[3], QUAD[0], QUAD[1]], IW, IH), d.corners, A4)
  assert.ok(pv.ok); assert.equal(inkTurn({ ...pv.rect, pxmm: 3 }, A4), 'no')
})

// The header is always at the top. A pattern that only looks like a QR finder square (here: three bars in the 1:1:3:1:1 rhythm, drawn
// at the foot of the sheet) must not turn an upright sheet upside down, nor keep an upside down one that way.
test('the header decides the way up even when a stray pattern fakes a QR finder square', () => {
  const s = sheet(), A4 = PAPERS.find((p) => p.value === 'a4')
  s.pages[0].els = s.pages[0].els.filter((e) => !e.qr)
  for (const [x, w] of [[14, 1.4], [16.8, 4.2], [22.4, 1.4]]) s.pages[0].els.push({ t: 'rect', x, y: 263, w, h: 22, fill: '#111111' })
  const flip = [QUAD[2], QUAD[3], QUAD[0], QUAD[1]]
  const up = scanSheet(photo(s, QUAD, IW, IH), { papers: ['a4'] }), down = scanSheet(photo(s, flip, IW, IH), { papers: ['a4'] })
  for (const [name, r] of [['upright photo', up], ['upside down photo', down]]) {
    assert.ok(r.ok, name); assert.equal(r.found, 6, name)
    assert.equal(inkTurn(r.rectified, A4), 'no', `${name}: the header is at the top of the result`)
  }
  assert.equal(up.upsideDown, 'no'); assert.equal(down.upsideDown, 'yes')
})
