import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { buildSheet, buildBatch, chunkPages, cleanPrint, DEFAULT_PRINT, qrPayload, parseQrPayload, qrItems, learnerKey, testCode, QR_MM } from '../lib/sheet.js'
import { sheetPdf } from '../lib/exportSheet.js'
import { pageGeometry } from '../lib/sheet.js'

const school = { schoolName: 'Sta. Ines Integrated High School', schoolYear: '2026-2027' }
const mk = (count = 40) => {
  const t = emptyTest('c1', '2026-2027', '2')
  t.id = 'test_abc123xyz'; t.title = 'Term 2 Examination'
  t.parts = [{ ...emptyPart('mc'), count }]
  return t
}
const kids = [
  { id: 'lrn_aaa111', lastName: 'Cruz', firstName: 'Juan', middleName: 'Dela Rosa', sex: 'M' },
  { id: 'lrn_bbb222', lastName: 'Reyes', firstName: 'Maria', middleName: '', sex: 'F' },
  { id: 'lrn_ccc333', lastName: 'Ñañez', firstName: 'Ana', middleName: 'Luz', sex: 'F' },
]
const qrRects = (pg) => pg.els.filter((e) => e.qr)
const box = (els) => ({ x1: Math.min(...els.map((e) => e.x)), y1: Math.min(...els.map((e) => e.y)), x2: Math.max(...els.map((e) => e.x + e.w)), y2: Math.max(...els.map((e) => e.y + e.h)) })

test('print settings: QR on and prefill off by default, old saved settings still load', () => {
  assert.equal(DEFAULT_PRINT.qr, true)
  assert.equal(DEFAULT_PRINT.prefill, false)
  const old = cleanPrint({ paper: 'letter', arrange: 'side' })
  assert.equal(old.qr, true); assert.equal(old.prefill, false)
  assert.equal(cleanPrint({ qr: false, prefill: true }).qr, false)
  assert.equal(cleanPrint({ qr: false, prefill: true }).prefill, true)
})

test('QR payload: test code, learner key, page; reads back', () => {
  const t = mk()
  assert.equal(testCode(t), 'C123XYZ'.slice(-6))
  assert.equal(learnerKey('lrn_mkx3f9a1'), 'mkx3f9a1')
  const p = qrPayload(t, kids[0], 2)
  assert.equal(p, `K1.${testCode(t)}.aaa111.2`)
  assert.deepEqual(parseQrPayload(p), { test: testCode(t), learner: 'aaa111', key: false, page: 2 })
  assert.deepEqual(parseQrPayload(qrPayload(t, null, 1)), { test: testCode(t), learner: '', key: false, page: 1 })
  assert.equal(parseQrPayload(qrPayload(t, null, 1, true)).key, true)
  assert.equal(parseQrPayload('hello'), null)
})

test('a learner sheet has the name printed and a QR inside the margin, clear of the marks and the score box', () => {
  const t = mk()
  const s = buildSheet({ school, test: t, opts: DEFAULT_PRINT, learner: { id: kids[0].id, name: 'CRUZ, JUAN DR.' } })
  const pg = s.pages[0]
  assert.ok(pg.els.some((e) => e.t === 'text' && e.text === 'CRUZ, JUAN DR.'))
  const q = box(qrRects(pg))
  assert.ok(qrRects(pg).length > 100)
  assert.ok(q.x2 <= s.w - 14 + 0.1 && q.y1 >= 10)
  assert.ok(Math.abs(q.x2 - q.x1 - QR_MM) < 0.1 && Math.abs(q.y2 - q.y1 - QR_MM) < 0.1)
  for (const m of pg.els.filter((e) => e.mark)) assert.ok(m.x + m.w < q.x1 || m.x > q.x2 || m.y + m.h < q.y1 || m.y > q.y2, 'QR touches a mark')
  const score = pg.els.find((e) => e.t === 'rect' && e.stroke && !e.qr)
  assert.ok(score.y > q.y2 || score.x > q.x2 || score.x + score.w < q.x1, 'QR overlaps the score box')
  // the first bubble row starts below the QR
  assert.ok(Math.min(...pg.bubbles.map((b) => b.y)) > q.y2)
})

test('QR also fits when the school name is off (title narrows) and when it is off entirely', () => {
  const t = mk()
  const noHead = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, letterhead: false }, learner: { id: 'lrn_x', name: 'A' } })
  const q = box(qrRects(noHead.pages[0]))
  const title = noHead.pages[0].els.find((e) => e.t === 'text' && e.bold && e.size > 4)
  assert.ok(Math.min(...noHead.pages[0].bubbles.map((b) => b.y)) > q.y2)
  assert.ok(title.text.length > 0)
  const off = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, qr: false } })
  assert.equal(qrRects(off.pages[0]).length, 0)
})

test('blank sheet carries the test QR; key sheet carries KEY; no learner name on either', () => {
  const t = mk(); t.key = {}
  const blank = buildSheet({ school, test: t, opts: DEFAULT_PRINT })
  assert.ok(qrRects(blank.pages[0]).length > 100)
  const key = buildSheet({ school, test: t, opts: DEFAULT_PRINT, mode: 'key', learner: { id: 'lrn_zzz', name: 'SHOULD NOT SHOW' } })
  assert.ok(!key.pages[0].els.some((e) => e.text === 'SHOULD NOT SHOW'))
  assert.ok(key.pages[0].els.some((e) => e.text === 'ANSWER KEY'))
})

test('a test that needs two pages: every page has a QR with its own page number, the name repeats on page 2', () => {
  const t = mk(100)
  const s = buildSheet({ school, test: t, opts: DEFAULT_PRINT, learner: { id: kids[1].id, name: 'REYES, MARIA' } })
  assert.ok(s.pages.length >= 2)
  s.pages.forEach((pg) => {
    assert.ok(qrRects(pg).length > 50)
    assert.ok(pg.els.some((e) => e.t === 'text' && e.text === 'REYES, MARIA'))
  })
  const a = JSON.stringify(qrRects(s.pages[0])), b = JSON.stringify(qrRects(s.pages[1]))
  assert.notEqual(a, b)
  for (const pg of s.pages) { const q = box(qrRects(pg)); assert.ok(q.x2 <= s.w - 14 + 0.1 && q.y1 >= 8) }
})

test('qrItems: empty when the text is too long', () => {
  assert.deepEqual(qrItems('x'.repeat(400), 0, 0, 17), [])
})

test('batch: one sheet per learner, then extras; blank copies; key', () => {
  const t = mk()
  const b = buildBatch({ school, test: t, opts: DEFAULT_PRINT, people: kids, extra: 2 })
  assert.equal(b.sheets, 5)
  assert.equal(b.seq.length, 5 * b.pagesPerSheet)
  assert.equal(b.layout.pages.length, 4) // three learners + one blank, the blank is stored once
  assert.ok(b.layout.pages.includes(b.seq[b.seq.length - 1]))
  assert.equal(b.seq[3], b.seq[4]) // the two extras are the same page
  const names = b.seq.slice(0, 3).map((pg) => pg.els.find((e) => e.t === 'text' && e.bold && e.size === 3.2 && e.text !== 'Name:')?.text)
  assert.deepEqual(names, ['Cruz, Juan DR.', 'Reyes, Maria', 'Ñañez, Ana L.'])
  const blank = buildBatch({ school, test: t, opts: DEFAULT_PRINT, copies: 4 })
  assert.equal(blank.sheets, 4); assert.equal(blank.seq.length, 4); assert.equal(blank.layout.pages.length, 1)
  const key = buildBatch({ school, test: t, opts: DEFAULT_PRINT, mode: 'key', copies: 9, people: kids })
  assert.equal(key.sheets, 1)
  const none = buildBatch({ school, test: t, opts: DEFAULT_PRINT, people: [], extra: 0 })
  assert.equal(none.sheets, 1)
})

test('chunkPages fills physical pages', () => {
  const seq = [1, 2, 3, 4, 5]
  assert.deepEqual(chunkPages(seq, 2), [[1, 2], [3, 4], [5]])
  assert.deepEqual(chunkPages(seq, 1).length, 5)
})

test('PDF of a learner batch: valid, one page per learner, 2 x 2 packs four', async () => {
  const t = mk()
  const people = Array.from({ length: 9 }, (_, i) => ({ id: `lrn_k${i}`, lastName: `L${i}`, firstName: 'F', middleName: '' }))
  for (const [arrange, pages] of [['single', 9], ['side', 5], ['grid', 3]]) {
    const opts = { ...DEFAULT_PRINT, arrange }
    const geo = pageGeometry(opts)
    const b = buildBatch({ school, test: t, opts, people })
    const groups = chunkPages(b.seq, geo.perPage)
    const bytes = await sheetPdf({ layout: b.layout, groups, geo, title: 'x' })
    const s = Buffer.from(bytes).toString('latin1')
    assert.match(s, new RegExp(`/Count ${pages} `), arrange)
    assert.equal(groups.length, pages)
    assert.ok(s.trimEnd().endsWith('%%EOF'))
    assert.ok(bytes.length < 600000)
  }
})
