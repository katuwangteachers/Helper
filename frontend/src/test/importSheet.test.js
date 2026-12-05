import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { buildSheet, DEFAULT_PRINT } from '../lib/sheet.js'
import { scanSheet } from '../lib/scan.js'
import { checkSheet } from '../lib/read.js'
import { analyseImport, stampPage, layoutInMm, customFrom, scanByLattice, scanByBoxes, boxFrame, boxedPage, kindLabel, findCircles } from '../lib/importSheet.js'
import { photo, school } from './scanFx.js'

const mkTest = () => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 'test_abc123xyz'; t.title = 'Quiz'
  t.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 10 }]
  return t
}
// "another app's sheet": our layout without the boxes and the QR; optional shaded answers
function foreign(t, answers = {}) {
  const sh = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, qr: false } })
  const pg = sh.pages[0]
  const els = pg.els.filter((e) => !e.mark && !e.qr)
  for (const b of pg.bubbles) if (answers[b.n] === b.tag) els.push({ t: 'circle', x: b.x, y: b.y, r: b.r, fill: '#111', stroke: '#111', sw: 0.3 })
  return { w: sh.w, h: sh.h, pages: [{ ...pg, els }], truth: pg.bubbles }
}
const flat = (sh, px = 8) => photo(sh, [[0, 0], [sh.w * px, 0], [sh.w * px, sh.h * px], [0, sh.h * px]], Math.round(sh.w * px), Math.round(sh.h * px), { shade: 0.1, noise: 4 })

test('finds the bubbles of a sheet with no boxes and numbers them like the original', () => {
  const t = mkTest(), sh = foreign(t), g = flat(sh)
  const a = analyseImport(g, t)
  assert.equal(a.ok, true); assert.equal(a.mode, 'plain')
  const k = sh.w / g.width
  const fit = layoutInMm(a.items, a.rPx, [k, 0, 0, 0, k, 0, 0, 0, 1], t)
  assert.equal(fit.bubbles.length, sh.truth.length)
  let bad = 0
  for (const b of fit.bubbles) { const o = sh.truth.find((x) => x.n === b.n && x.tag === b.tag); if (!o || Math.hypot(o.x - b.x, o.y - b.y) > 0.6) bad++ }
  assert.equal(bad, 0)
  assert.deepEqual(fit.issues, [])
})

test('a stamped copy has the six boxes and reads with the normal scanner', () => {
  const t = mkTest(), sh = foreign(t), g = flat(sh)
  const a = analyseImport(g, t)
  const st = stampPage(g, 'a4', { pxmm: 8 })
  const fit = layoutInMm(a.items, a.rPx, st.H, t)
  assert.equal(fit.bubbles.length, sh.truth.length)
  // shade answers on the foreign sheet, stamp the same way, scan it as a photo
  const ans = {}; for (let n = 1; n <= 30; n++) ans[n] = 'ABCD'[n % 4]; for (let n = 31; n <= 40; n++) ans[n] = n % 2 ? 'T' : 'F'
  const filled = flat(foreign(t, ans))
  const stamped = stampPage(filled, 'a4', { pxmm: 8 }).raster
  const res = scanSheet({ ...stamped, gray: true })
  assert.equal(res.ok, true, res.reason)
  assert.equal(res.found, 6)
  const out = checkSheet(res.rectified, fit.bubbles, t, 'A', {})
  const got = out.rows.filter((r) => r.status === 'ok' && r.answer === ans[r.n]).length
  assert.ok(got >= 39, `read ${got} of 40`)
})

test('reads a skewed photo with no boxes at all by lining up the bubbles', () => {
  const t = mkTest(), blank = foreign(t), g = flat(blank)
  const a = analyseImport(g, t), k = blank.w / g.width
  const fit = layoutInMm(a.items, a.rPx, [k, 0, 0, 0, k, 0, 0, 0, 1], t)
  const custom = customFrom({ kind: 'lattice', paper: 'a4', name: 'x', fit })
  const ans = {}; for (let n = 1; n <= 30; n++) ans[n] = 'ABCD'[(n * 3) % 4]; for (let n = 31; n <= 40; n++) ans[n] = n % 3 ? 'F' : 'T'
  const sh = foreign(t, ans)
  const IW = 1950, IH = 2550
  const shot = photo(sh, [[315, 240], [1635, 300], [1575, 2100], [240, 2040]], IW, IH, { shade: 0.3, noise: 6 })
  const res = scanByLattice(shot, custom)
  assert.equal(res.ok, true, res.reason)
  const out = checkSheet(res.rectified, fit.bubbles, t, 'A', {})
  const got = out.rows.filter((r) => r.status === 'ok' && r.answer === ans[r.n]).length
  assert.ok(got >= 38, `read ${got} of 40`)
  // the same page turned upside down
  const up = photo(sh, [[1575, 2100], [240, 2040], [315, 240], [1635, 300]], IW, IH, { shade: 0.3, noise: 6 })
  const r2 = scanByLattice(up, custom)
  assert.equal(r2.ok, true, r2.reason)
  assert.ok(checkSheet(r2.rectified, fit.bubbles, t, 'A', {}).rows.filter((r) => r.status === 'ok' && r.answer === ans[r.n]).length >= 38)
})

test('a page that is not this sheet is refused', () => {
  const t = mkTest(), g = flat(foreign(t)), a = analyseImport(g, t), k = 210 / g.width
  const custom = customFrom({ kind: 'lattice', paper: 'a4', name: 'x', fit: layoutInMm(a.items, a.rPx, [k, 0, 0, 0, k, 0, 0, 0, 1], t) })
  const blankPage = { data: new Uint8ClampedArray(800 * 1000).fill(240), width: 800, height: 1000, gray: true }
  assert.equal(scanByLattice(blankPage, custom).ok, false)
})

// a sheet that does not look like ours: two columns of 25, five choices A-E, a gap after every 5 rows, a letter inside each bubble
function odd(answers = {}) {
  const W = 210, H = 297, els = [], truth = []
  for (let col = 0; col < 2; col++) for (let i = 0; i < 25; i++) {
    const n = col * 25 + i + 1, y = 40 + i * 8.2 + Math.floor(i / 5) * 5, x0 = 22 + col * 95
    for (let j = 0; j < 5; j++) {
      const x = x0 + 12 + j * 9.5
      els.push({ t: 'circle', x, y, r: 2.6, stroke: '#111', sw: 0.35, fill: answers[n] === 'ABCDE'[j] ? '#111' : 'none' })
      if (answers[n] !== 'ABCDE'[j]) els.push({ t: 'rect', x: x - 0.5, y: y - 0.8, w: 1, h: 1.6, fill: '#111' })
      truth.push({ n, tag: 'ABCDE'[j], x, y })
    }
    els.push({ t: 'rect', x: x0, y: y - 0.8, w: 3, h: 1.6, fill: '#111' })
  }
  return { w: W, h: H, pages: [{ els }], truth }
}
test('another app layout: 5 choices, blocks of 5, letters inside, numbered down the columns', () => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 't_odd'; t.parts = [{ ...emptyPart('mc'), count: 50 }]
  const sh = odd(), g = flat(sh)
  const a = analyseImport(g, t)
  assert.equal(a.ok, true)
  const k = sh.w / g.width
  const fit = layoutInMm(a.items, a.rPx, [k, 0, 0, 0, k, 0, 0, 0, 1], t)
  assert.equal(fit.bubbles.length, 50 * 4) // E is not part of the test, so it is dropped
  assert.equal(fit.issues.length, 0)
  const ok = fit.bubbles.every((b) => { const o = sh.truth.find((x) => x.n === b.n && x.tag === b.tag); return o && Math.hypot(o.x - b.x, o.y - b.y) < 0.6 })
  assert.ok(ok, 'numbering or tags differ from the sheet')
  const across = analyseImport(g, t, { order: 'across' })
  assert.equal(across.items.find((i) => i.n === 2).bubbles[0].x > g.width / 2, true) // item 2 is in the right column when numbering across
})
test('a test with more items than the sheet says so', () => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 't_odd2'; t.parts = [{ ...emptyPart('mc'), count: 60 }]
  const sh = odd(), g = flat(sh), a = analyseImport(g, t), k = sh.w / g.width
  const fit = layoutInMm(a.items, a.rPx, [k, 0, 0, 0, k, 0, 0, 0, 1], t)
  assert.match(fit.issues[0], /50 of the 60/)
})

test('a test with an imported sheet prints that page, and the key sheet shades the key', async () => {
  const { keyToString, parseKeyString } = await import('../lib/tests.js')
  const t = mkTest(), g = flat(foreign(t)), a = analyseImport(g, t)
  const st = stampPage(g, 'a4', { pxmm: 4 })
  const fit = layoutInMm(a.items, a.rPx, st.H, t)
  t.customSheet = customFrom({ kind: 'stamped', paper: 'a4', name: 'x', fit, image: 'data:image/png;base64,AAAA', test: t })
  t.key = parseKeyString(t, 'A'.repeat(30) + 'T'.repeat(10)).answers
  const learner = buildSheet({ school, test: t, opts: DEFAULT_PRINT })
  assert.equal(learner.pages.length, 1); assert.equal(learner.pages[0].els.length, 1); assert.equal(learner.pages[0].els[0].t, 'image')
  assert.equal(learner.pages[0].bubbles.length, fit.bubbles.length)
  const key = buildSheet({ school, test: t, opts: DEFAULT_PRINT, mode: 'key' })
  assert.equal(key.pages[0].els.length, 1 + 40, 'one shaded circle for each of the 40 key answers')
})

test('a phone photo of the blank sheet is straightened, then read like a scan', async () => {
  const { flattenPhoto, rotateGray } = await import('../lib/importSheet.js')
  const t = mkTest(), sh = foreign(t)
  const shot = photo(sh, [[315, 240], [1635, 300], [1575, 2100], [240, 2040]], 1950, 2550, { shade: 0.3, noise: 6 })
  const f = flattenPhoto(shot)
  assert.equal(f.ok, true); assert.equal(f.paper, 'a4')
  const a = analyseImport(f.gray, t), k = 210 / f.gray.width
  const fit = layoutInMm(a.items, a.rPx, [k, 0, 0, 0, k, 0, 0, 0, 1], t)
  assert.equal(fit.bubbles.length, sh.truth.length)
  const bad = fit.bubbles.filter((b) => { const o = sh.truth.find((x) => x.n === b.n && x.tag === b.tag); return !o || Math.hypot(o.x - b.x, o.y - b.y) > 1.2 }).length
  assert.equal(bad, 0)
  // the same photo taken with the phone turned on its side: the rotate step puts it right again
  const side = rotateGray(shot, 1), f2 = flattenPhoto(side)
  assert.equal(f2.ok, true); assert.equal(f2.gray.width < f2.gray.height, true)
})

test('a sheet printed from this app is not refused: it is imported and flagged', () => {
  const t = mkTest()
  const sh = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT } })
  const pg = sh.pages[0]
  const g = flat({ w: sh.w, h: sh.h, pages: [pg] })
  const a = analyseImport(g, t)
  assert.equal(a.ok, true, a.reason)
  assert.equal(a.mode, 'plain')
  assert.equal(a.ownSheet, true)
  assert.ok(a.items.length >= 40)
})

test('stray round marks away from the bubbles are not counted as items', () => {
  const t = mkTest(), sh = foreign(t), pg = sh.pages[0]
  const r = pg.bubbles[0].r
  const els = [...pg.els, { t: 'circle', x: 10, y: 8, r, fill: '#fff', stroke: '#111', sw: 0.4 }, { t: 'circle', x: sh.w - 10, y: sh.h - 8, r, fill: '#fff', stroke: '#111', sw: 0.4 }]
  const a = analyseImport(flat({ w: sh.w, h: sh.h, pages: [{ ...pg, els }] }), t)
  assert.equal(a.ok, true, a.reason)
  assert.equal(a.items.length, 40)
  const base = analyseImport(flat(sh), t)
  assert.equal(a.bands, base.bands)
})

test('the test follows the sheet: items and choices are set from what was found', async () => {
  const { adaptParts } = await import('../lib/importSheet.js')
  const mk = (n, b) => Array.from({ length: n }, (_, i) => ({ n: i + 1, bubbles: Array.from({ length: b }, () => ({ x: 0, y: 0 })) }))
  const t = emptyTest('c1', '2026-2027', '1')
  const a = adaptParts(t, mk(50, 4))
  assert.equal(a.changed, true); assert.equal(a.count, 50); assert.equal(a.parts[0].count, 50); assert.equal(a.parts[0].choices, 4)
  assert.equal(adaptParts(t, mk(10, 4)).changed, false)
  assert.equal(adaptParts(t, mk(20, 3)).parts[0].choices, 3)
  const t2 = mkTest(); const b = adaptParts(t2, mk(50, 4))
  assert.equal(b.parts.reduce((n, p) => n + p.count, 0), 50); assert.equal(b.parts.length, 2)
  assert.equal(adaptParts(t, mk(150, 4)).count, 100)
})

// hard photos: a letter inside every bubble, a heading made of round letters, low resolution and low contrast
const hard = (px, k, text) => {
  const t = mkTest(); t.parts = [{ ...emptyPart('mc'), count: 50 }]
  const sh = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, qr: false } }), pg = sh.pages[0], r0 = pg.bubbles[0].r
  const els = pg.els.filter((e) => !e.qr && e.t !== 'text')
  for (const b of pg.bubbles) els.push({ t: 'circle', x: b.x, y: b.y, r: b.r * 0.42, fill: '#222', stroke: '#222', sw: 0.2 })
  if (text) for (let i = 0; i < 30; i++) els.push({ t: 'circle', x: 30 + i * r0 * 2.3, y: 34, r: r0 * 0.95, fill: 'none', stroke: '#222', sw: 0.5 })
  const s2 = { w: sh.w, h: sh.h, pages: [{ ...pg, els }] }
  let g = photo(s2, [[0, 0], [sh.w * px, 0], [sh.w * px, sh.h * px], [0, sh.h * px]], Math.round(sh.w * px), Math.round(sh.h * px), { shade: 0.25, noise: 5 })
  g = { ...g, gray: true }
  if (px < 8) { const { data, width: w, height: h } = g, o = new Uint8ClampedArray(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += data[(y + j) * w + x + i]; o[y * w + x] = s / 9 } g = { data: o, width: w, height: h, gray: true } }
  g = { ...g, data: g.data.map((v) => Math.min(255, Math.max(0, 235 - (235 - v) * k))) }
  return { t, a: analyseImport(g, t) }
}
test('a heading of round letters is not read as items', () => {
  const { a } = hard(8, 1, true)
  assert.equal(a.ok, true); assert.equal(a.items.length, 50)
})
test('a small, pale, blurred photo still gives every item with its four bubbles', () => {
  for (const [px, k] of [[5, 0.55], [3.5, 0.55]]) {
    const { a } = hard(px, k, true)
    assert.equal(a.ok, true); assert.equal(a.items.length, 50, `px ${px}`)
    assert.ok(a.items.every((i) => i.bubbles.length === 4), `px ${px}: four bubbles each`)
  }
})

// ---- a photo that leans or is turned a few degrees (items must still be numbered 1, 2, 3 ... down each column) ----
test('a leaning photo of a 3-column sheet is numbered like the original, not split into bands', () => {
  const t = mkTest(), blank = foreign(t)
  for (const deg of [2, -3, 5]) {
    const a0 = deg * Math.PI / 180, IW = 1950, IH = 2550, cx = IW / 2, cy = IH / 2, hw = 650, hh = 900
    const quad = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [cx + x * Math.cos(a0) - y * Math.sin(a0), cy + x * Math.sin(a0) + y * Math.cos(a0)])
    const shot = photo(blank, quad, IW, IH, { shade: 0.3, noise: 6 })
    const a = analyseImport(shot, t)
    assert.equal(a.ok, true, `${deg} deg: ${a.reason}`)
    assert.equal(a.items.length, 40, `${deg} deg: items`)
    const k = blank.w / (hw * 2) // approximate mm per px of the placed page; only the order matters here
    const byN = new Map(a.items.map((i) => [i.n, i]))
    // each next item in the same column sits below the previous one
    for (let n = 2; n <= 40; n++) {
      const p = byN.get(n - 1), q = byN.get(n)
      const sameCol = Math.abs((q.bubbles[0].x - p.bubbles[0].x) * k) < 30
      if (sameCol) assert.ok(q.y > p.y, `${deg} deg: item ${n} is below item ${n - 1}`)
    }
  }
})

test('numbering ignores tilt, bridges one missing bubble and keeps the letters in place', async () => {
  const { numberItems } = await import('../lib/importSheet.js')
  const R = 9
  const make = (deg, { drop = [], cols = [60, 235, 390], rows = 17, count = 50, choices = 4, y0 = 90 } = {}) => {
    const a = deg * Math.PI / 180, pts = []
    let n = 1, left = count
    for (const cx of cols) for (let ri = 0; ri < rows && left > 0; ri++, left--, n++) for (let k = 0; k < choices; k++) {
      if (drop.includes(n) && drop.k === k) continue
      const x = cx + k * 25, y = y0 + ri * 30.5
      pts.push({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a), n, k })
    }
    return pts
  }
  for (const deg of [0, 2, -3, 5]) {
    const num = numberItems(make(deg), R)
    assert.equal(num.items.length, 50, `${deg} deg`); assert.equal(num.bands, 1)
    assert.ok(num.items.every((it) => it.bubbles.every((b) => b.n === it.n)), `${deg} deg: item numbers follow the sheet`)
  }
  // item 4, 20 and 33 have no B: still three separate items of the right number, and C and D keep their slots
  const drop = [4, 20, 33]; drop.k = 1
  const num = numberItems(make(3, { drop }), R)
  assert.equal(num.items.length, 50)
  for (const n of drop) assert.deepEqual(num.items[n - 1].bubbles.map((b) => b.slot), [0, 2, 3])
  // two blocks, one under the other, are two bands numbered one after the other
  const lower = make(2, { cols: [60, 235], rows: 10, count: 20, y0: 520 }).map((p) => ({ ...p, n: p.n + 30 }))
  const upper = make(2, { rows: 10, count: 30 })
  const two = numberItems([...upper, ...lower], R)
  assert.equal(two.bands, 2); assert.equal(two.items.length, 50)
  assert.ok(two.items.every((it) => it.bubbles.every((b) => b.n === it.n)))
  // across: row by row
  const across = []
  let n = 1
  for (let ri = 0; ri < 5; ri++) for (const cx of [60, 235, 390]) { for (let k = 0; k < 4; k++) across.push({ x: cx + k * 25 + ri * 0.4 * 3, y: 90 + ri * 30.5 + (cx / 390) * 6, n }); n++ }
  const ac = numberItems(across, R, { order: 'across' })
  assert.ok(ac.items.every((it) => it.bubbles.every((b) => b.n === it.n)))
})

// ---- paste from the clipboard (a screenshot of the sheet) ----
test('a pasted screenshot is taken from a paste event, a text paste is left alone', async () => {
  const { imageFromPaste, imageFromClipboardItems } = await import('../lib/importLoad.js')
  const png = new File([new Uint8Array([137, 80, 78, 71])], 'image.png', { type: 'image/png' })
  const ev = (items, files = []) => ({ items, files })
  const item = (kind, type, file) => ({ kind, type, getAsFile: () => file })
  const got = imageFromPaste(ev([item('string', 'text/plain', null), item('file', 'image/png', png)]))
  assert.ok(got instanceof File); assert.equal(got.type, 'image/png'); assert.match(got.name, /\.png$/)
  assert.equal(imageFromPaste(ev([item('string', 'text/plain', null)])), null)                       // only text
  assert.equal(imageFromPaste(ev([item('file', 'application/pdf', new File([], 'a.pdf'))])), null) // a file that is not a picture
  assert.ok(imageFromPaste(ev([], [png])))                                                          // some browsers fill `files` only
  assert.equal(imageFromPaste(null), null)

  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
  const api = [{ types: ['text/html'], getType: async () => { throw new Error('no') } }, { types: ['text/plain', 'image/png'], getType: async (t) => { assert.equal(t, 'image/png'); return blob } }]
  const f = await imageFromClipboardItems(api)
  assert.ok(f instanceof File); assert.equal(f.size, 3); assert.equal(f.type, 'image/png')
  assert.equal(await imageFromClipboardItems([{ types: ['text/plain'], getType: async () => blob }]), null)
  assert.equal(await imageFromClipboardItems([]), null)
})

// another app's sheet that already carries the six black boxes (no QR code), optional shaded answers
function boxed(t, answers = {}) {
  const sh = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, qr: false } })
  const pg = sh.pages[0], els = [...pg.els.filter((e) => !e.qr)]
  for (const b of pg.bubbles) if (answers[b.n] === b.tag) els.push({ t: 'circle', x: b.x, y: b.y, r: b.r, fill: '#111', stroke: '#111', sw: 0.3 })
  return { w: sh.w, h: sh.h, pages: [{ ...pg, els }], truth: pg.bubbles }
}

test('the black boxes of a page are found, and they set the page onto the sheet', () => {
  const t = mkTest(), sh = boxed(t), g = flat(sh)
  const a = analyseImport(g, t)
  assert.equal(a.ok, true, a.reason)
  assert.equal(a.ownSheet, true)
  assert.ok(a.boxes, 'the boxes are reported')
  assert.equal(a.boxes.found, 6); assert.equal(a.boxes.paper, 'a4'); assert.equal(a.boxes.marks.length, 6)
  assert.ok(a.boxes.marks.every((m) => m.found))
  // the boxes line the page up: every bubble lands on the real one
  const fit = layoutInMm(a.items, a.rPx, a.boxes.H, t)
  assert.equal(fit.bubbles.length, sh.truth.length)
  const bad = fit.bubbles.filter((b) => { const o = sh.truth.find((x) => x.n === b.n && x.tag === b.tag); return !o || Math.hypot(o.x - b.x, o.y - b.y) > 0.8 }).length
  assert.equal(bad, 0)
  // a page without boxes has none to set
  assert.equal(analyseImport(flat(foreign(t)), t).boxes, null)
})

test('a leaning photo of a page with boxes is set by its boxes, not by guessing', () => {
  const t = mkTest(), sh = boxed(t)
  const shot = photo(sh, [[315, 240], [1635, 300], [1575, 2100], [240, 2040]], 1950, 2550, { shade: 0.3, noise: 6 })
  const a = analyseImport(shot, t)
  assert.equal(a.ok, true, a.reason)
  assert.equal(a.boxes.found, 6)
  const fit = layoutInMm(a.items, a.rPx, a.boxes.H, t)
  const bad = fit.bubbles.filter((b) => { const o = sh.truth.find((x) => x.n === b.n && x.tag === b.tag); return !o || Math.hypot(o.x - b.x, o.y - b.y) > 1.2 }).length
  assert.equal(bad, 0)
  const page = boxedPage(shot, a.boxes, { pxmm: 4 })
  assert.equal(page.raster.width, 210 * 4)
  assert.equal(scanSheet({ ...page.raster, gray: true }).found, 6, 'the saved page has its boxes in the right place')
})

test('a sheet set by its boxes is read from a photo, even when the photo is upside down', () => {
  const t = mkTest(), blank = boxed(t), a = analyseImport(flat(blank), t)
  const fit = layoutInMm(a.items, a.rPx, a.boxes.H, t)
  const custom = customFrom({ kind: 'boxes', paper: 'a4', name: 'x', fit })
  assert.equal(kindLabel(custom), 'Black boxes found and set')
  const ans = {}; for (let n = 1; n <= 30; n++) ans[n] = 'ABCD'[(n * 3) % 4]; for (let n = 31; n <= 40; n++) ans[n] = n % 3 ? 'F' : 'T'
  const sh = boxed(t, ans), IW = 1950, IH = 2550
  const upright = photo(sh, [[315, 240], [1635, 300], [1575, 2100], [240, 2040]], IW, IH, { shade: 0.3, noise: 6 })
  const upside = photo(sh, [[1575, 2100], [240, 2040], [315, 240], [1635, 300]], IW, IH, { shade: 0.3, noise: 6 })
  for (const [name, shot] of [['upright', upright], ['upside down', upside]]) {
    const res = scanByBoxes(shot, custom)
    assert.equal(res.ok, true, res.reason)
    const out = checkSheet(res.rectified, fit.bubbles, t, 'A', {})
    const got = out.rows.filter((r) => r.status === 'ok' && r.answer === ans[r.n]).length
    assert.ok(got >= 38, `${name}: read ${got} of 40`)
  }
})

test('an imported sheet is turned by its bubbles only: an upright photo is never reported as turned', () => {
  const t = mkTest(), blank = boxed(t), a = analyseImport(flat(blank), t)
  const fit = layoutInMm(a.items, a.rPx, a.boxes.H, t)
  const custom = customFrom({ kind: 'boxes', paper: 'a4', name: 'x', fit })
  const sh = boxed(t, {}), IW = 1950, IH = 2550
  const upright = photo(sh, [[315, 240], [1635, 300], [1575, 2100], [240, 2040]], IW, IH, { shade: 0.3, noise: 6 })
  const upside = photo(sh, [[1575, 2100], [240, 2040], [315, 240], [1635, 300]], IW, IH, { shade: 0.3, noise: 6 })
  const up = scanByBoxes(upright, custom), down = scanByBoxes(upside, custom)
  assert.equal(up.ok && down.ok, true)
  assert.notEqual(up.upsideDown, 'yes')
  assert.ok(!up.flags.some((f) => /upside down|sideways/.test(f)), 'no turn is reported for the upright photo')
  assert.equal(down.upsideDown, 'yes')
})
