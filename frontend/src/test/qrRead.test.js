import test from 'node:test'
import assert from 'node:assert/strict'
import { qrMatrix } from '../lib/qr.js'
import { decodeQrMatrix, rsRepair, readQr } from '../lib/qrRead.js'
import { scanSheet } from '../lib/scan.js'
import { buildSheet, DEFAULT_PRINT, parseQrPayload, qrPayload } from '../lib/sheet.js'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { photo, makeSheet, school, IW, IH, QUAD, turned } from './scanFx.js'

const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

test('every matrix the encoder makes is read back (versions, levels, masks, unicode)', () => {
  const texts = ['K1.ABCDEF.mx4ac2rsm7ikeh.1', 'K1.ABCDEF..1', 'K1.ABCDEF.KEY.2.B', 'ñandú 日本語', 'x'.repeat(100), 'y'.repeat(200)]
  let n = 0
  for (const t of texts) for (const ecc of ['L', 'M']) for (let mask = 0; mask < 8; mask++) {
    const m = qrMatrix(t, { ecc, mask })
    if (!m) continue
    const r = decodeQrMatrix(m.rows)
    assert.ok(r, `${t.slice(0, 10)} ${ecc} ${mask}`)
    assert.equal(r.text, t); assert.equal(r.ecc, ecc); assert.equal(r.mask, mask); n++
  }
  assert.ok(n >= 80)
})

test('Reed-Solomon repairs up to half of the error codewords and refuses more', () => {
  const m = qrMatrix('K1.ABCDEF.mx4ac2rsm7ikeh.1.B', { ecc: 'M' }) // version 3: 26 error codewords, one block
  const rnd = rng(11)
  for (let trial = 0; trial < 20; trial++) {
    const rows = m.rows.map((r) => r.slice())
    for (let i = 0; i < 5; i++) { const x = 9 + Math.floor(rnd() * (m.size - 9)), y = 9 + Math.floor(rnd() * (m.size - 9)); rows[y][x] = !rows[y][x] }
    const r = decodeQrMatrix(rows)
    assert.ok(r && r.text === 'K1.ABCDEF.mx4ac2rsm7ikeh.1.B', `trial ${trial}`)
  }
  const cw = Array.from({ length: 30 }, (_, i) => (i * 13 + 5) & 255)
  assert.equal(rsRepair(cw.slice(), 10) < 0, true) // random bytes are not a codeword
})

test('noise and a blank matrix give null, not wrong text', () => {
  const rnd = rng(5)
  for (const size of [21, 25, 29]) {
    const rows = Array.from({ length: size }, () => Array.from({ length: size }, () => rnd() > 0.5))
    assert.equal(decodeQrMatrix(rows), null)
  }
  assert.equal(decodeQrMatrix(Array.from({ length: 25 }, () => new Array(25).fill(false))), null)
  assert.equal(decodeQrMatrix([[true]]), null)
})

const t1 = () => { const t = emptyTest('c1', '2026-2027', '1'); t.id = 'test_abc123xyz'; t.title = 'Quiz'; t.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 10 }]; return t }
const learner = { id: 'lrn_mx4ac2rsm7ikeh', name: 'CRUZ, JUAN D.' }
const cut = (sheet, n) => ({ ...sheet, pages: [sheet.pages[n]] }) // photo() draws pages[0]

test('a tilted photo of a learner sheet gives test, learner, page', () => {
  const sh = buildSheet({ school, test: t1(), opts: DEFAULT_PRINT, learner })
  const r = scanSheet(photo(sh, QUAD, IW, IH))
  assert.equal(r.ok, true, r.reason)
  const code = qrPayload(t1(), learner, 1).split('.')[1]
  assert.equal(r.qrText, `K1.${code}.mx4ac2rsm7ikeh.1.S1`) // the bubble size (normal = S1) is in the code too
  assert.deepEqual(r.qrInfo, { test: code, learner: 'mx4ac2rsm7ikeh', key: false, page: 1, set: '', bubble: 1 })
  assert.equal(r.flags.length, 0, r.flags.join('|'))
})

test('a blank sheet, a key sheet and page 2 of a long test', () => {
  const t = t1(); t.parts = [{ ...emptyPart('mc'), count: 100 }]
  const code = qrPayload(t, null, 1).split('.')[1]
  const blank = scanSheet(photo(buildSheet({ school, test: t, opts: DEFAULT_PRINT }), QUAD, IW, IH))
  assert.deepEqual(blank.qrInfo, { test: code, learner: '', key: false, page: 1, set: '', bubble: 1 })
  const key = scanSheet(photo(buildSheet({ school, test: t, opts: DEFAULT_PRINT, mode: 'key' }), QUAD, IW, IH))
  assert.deepEqual(key.qrInfo, { test: code, learner: '', key: true, page: 1, set: '', bubble: 1 })
  const long = buildSheet({ school, test: t, opts: DEFAULT_PRINT, learner })
  assert.ok(long.pages.length >= 2, 'the test needs two pages')
  const p2 = scanSheet(photo(cut(long, 1), QUAD, IW, IH))
  assert.equal(p2.ok, true, p2.reason)
  assert.deepEqual(p2.qrInfo, { test: code, learner: 'mx4ac2rsm7ikeh', key: false, page: 2, set: '', bubble: 1 })
})

test('the set letter comes through (test with 2 sets)', () => {
  const t = t1(); t.sets = 2
  const code = qrPayload(t, null, 1, false, 'B').split('.')[1]
  const r = scanSheet(photo(buildSheet({ school, test: t, opts: DEFAULT_PRINT, learner, set: 'B' }), QUAD, IW, IH))
  assert.equal(r.ok, true, r.reason)
  assert.deepEqual(r.qrInfo, { test: code, learner: 'mx4ac2rsm7ikeh', key: false, page: 1, set: 'B', bubble: 1 })
})

test('sideways and upside down photos still give the text', () => {
  const sh = buildSheet({ school, test: t1(), opts: DEFAULT_PRINT, learner })
  for (const n of [1, 2, 3]) {
    const T = turned(QUAD, n)
    const r = scanSheet(photo(sh, T.q, T.w, T.h))
    assert.equal(r.ok, true, r.reason)
    assert.equal(r.qrInfo?.learner, 'mx4ac2rsm7ikeh', `turn ${n}`)
  }
})

test('the text decides the turn when the finder squares could not (QR only reads the right way up)', () => {
  const sh = makeSheet('a4')
  const r = scanSheet(photo(sh, QUAD, IW, IH))
  const up = readQr(r.rectified)
  assert.equal(up.ok, true)
  const n = r.rectified.data.length, flipped = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) flipped[i] = r.rectified.data[n - 1 - i]
  assert.equal(readQr({ ...r.rectified, data: flipped }).ok, false)
})

test('a QR drawn but broken says so in plain words', () => {
  const sh = makeSheet('a4')
  const ph = photo(sh, QUAD, IW, IH)
  // smear a band over the QR in the photo (about the top right 30 mm): finder squares survive in part, text cannot be read
  const rnd = rng(9)
  for (let y = 330; y < 560; y++) for (let x = 1330; x < 1560; x++) if (rnd() > 0.35) ph.data[y * ph.width + x] = rnd() > 0.5 ? 30 : 230
  const r = scanSheet(ph)
  assert.equal(r.ok, true, r.reason)
  assert.equal(r.qrText, '')
  assert.ok(r.flags.some((f) => /QR code/.test(f)) || r.upsideDown === 'unknown')
})

test('a smaller or softer photo (about 110 dpi, then blurred) still reads', () => {
  const sh = buildSheet({ school, test: t1(), opts: DEFAULT_PRINT, learner })
  const IW2 = 1300, IH2 = 1700, Q2 = QUAD.map(([x, y]) => [x * 1300 / IW, y * 1700 / IH])
  const small = scanSheet(photo(sh, Q2, IW2, IH2))
  assert.equal(small.ok, true, small.reason)
  assert.equal(small.qrInfo?.learner, 'mx4ac2rsm7ikeh')
  const ph = photo(sh, QUAD, IW, IH)
  const b = new Uint8ClampedArray(ph.data.length)
  for (let y = 1; y < ph.height - 1; y++) for (let x = 1; x < ph.width - 1; x++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += ph.data[(y + dy) * ph.width + x + dx]; b[y * ph.width + x] = s / 9 }
  const soft = scanSheet({ ...ph, data: b })
  assert.equal(soft.ok, true, soft.reason)
  assert.equal(soft.qrInfo?.learner, 'mx4ac2rsm7ikeh')
})

test('parseQrPayload agrees with what the reader gives', () => {
  const t = t1()
  const text = qrPayload(t, learner, 1, false, '')
  assert.equal(parseQrPayload(text).learner, 'mx4ac2rsm7ikeh')
})
