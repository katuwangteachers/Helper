import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSheet, pageGeometry, physicalPages, cleanPrint, bubbleDiameter, clampCopies, printError, fitText, DEFAULT_PRINT } from '../src/lib/sheet.js'
import { emptyTest, emptyPart, cleanTest } from '../src/lib/tests.js'

const P = (type, count, o = {}) => ({ ...emptyPart(type), count, ...o })
const mk = (parts, extra = {}) => cleanTest({ ...emptyTest('c1', '2026-2027', '2'), id: 'tst_abc123xyz', title: 'Math 9', parts, ...extra })

test('A4 is the default paper', () => {
  assert.equal(DEFAULT_PRINT.paper, 'a4')
  const g = pageGeometry({})
  assert.deepEqual([g.perPage, g.pageW, g.pageH, g.sheetW, g.sheetH, g.scale], [1, 210, 297, 210, 297, 1])
  assert.equal(cleanPrint({ paper: 'nope', perPage: 7 }).paper, 'a4')
  assert.equal(cleanPrint({ arrange: 'nope' }).arrange, 'single')
  assert.equal(cleanPrint({ perPage: 2 }).arrange, 'side') // saved by s12
})
test('paper sizes: Letter and Long', () => {
  assert.equal(pageGeometry({ paper: 'letter' }).pageH, 279.4)
  assert.equal(pageGeometry({ paper: 'long' }).pageH, 330.2)
})
test('1 x 2 landscape: A4 turned sideways, two shrunk sheets, one cut line', () => {
  const g = pageGeometry({ arrange: 'side' })
  assert.equal(g.pageW, 297); assert.equal(g.pageH, 210)
  assert.equal(g.sheetW, 210); assert.equal(g.sheetH, 297) // the sheet is still a full A4
  assert.equal(g.perPage, 2); assert.equal(g.cells.length, 2); assert.equal(g.cuts.length, 1)
  assert.ok(g.scale > 0.6 && g.scale < 0.7)
})
test('2 x 2 portrait: four shrunk sheets, two cut lines, everything inside the page', () => {
  const g = pageGeometry({ arrange: 'grid' })
  assert.equal(g.pageW, 210); assert.equal(g.pageH, 297)
  assert.equal(g.perPage, 4); assert.equal(g.cells.length, 4); assert.equal(g.cuts.length, 2)
  for (const c of g.cells) {
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + 210 * c.s <= 210 + 0.01 && c.y + 297 * c.s <= 297 + 0.01)
  }
  // sheets do not overlap: the gap between neighbours is 16 mm scaled
  assert.ok(Math.abs(g.cells[1].x - g.cells[0].x - (210 + 16) * g.scale) < 0.01)
})
test('every arrangement and paper keeps all cells inside the page', () => {
  for (const paper of ['a4', 'letter', 'long']) for (const arrange of ['single', 'side', 'grid']) {
    const g = pageGeometry({ paper, arrange })
    for (const c of g.cells) {
      assert.ok(c.x >= -0.01 && c.y >= -0.01 && c.x + g.sheetW * c.s <= g.pageW + 0.01 && c.y + g.sheetH * c.s <= g.pageH + 0.01, `${paper} ${arrange}`)
    }
  }
})
test('one bubble per choice per item, 6 registration marks', () => {
  const l = buildSheet({ school: { schoolName: 'S' }, test: mk([P('mc', 50)]), opts: {} })
  assert.equal(l.pages.length, 1)
  assert.equal(l.pages[0].bubbles.length, 200)
  assert.equal(l.pages[0].els.filter((e) => e.mark).length, 6)
  assert.equal(new Set(l.pages[0].bubbles.map((b) => b.n)).size, 50)
})
test('mixed parts: T/F has 2 bubbles, pool of 10 numbers has 10', () => {
  const l = buildSheet({ school: {}, test: mk([P('tf', 5), P('pool', 4, { tagStyle: 'numbers', poolSize: 10 })]), opts: {} })
  const all = l.pages.flatMap((p) => p.bubbles)
  assert.equal(all.filter((b) => b.n <= 5).length, 10)
  assert.deepEqual(all.filter((b) => b.n === 6).map((b) => b.tag), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
})
test('every bubble stays inside the marks on every paper', () => {
  for (const opts of [{}, { paper: 'letter' }, { paper: 'long' }, { arrange: 'side' }, { paper: 'letter', arrange: 'grid' }]) {
    const g = pageGeometry(opts)
    const l = buildSheet({ school: { schoolName: 'S' }, test: mk([P('mc', 60), P('tf', 10), P('pool', 10, { poolSize: 10 })]), opts })
    for (const b of l.pages.flatMap((p) => p.bubbles)) {
      assert.ok(b.x - b.r >= 14 - 0.01 && b.x + b.r <= g.sheetW - 14 + 0.01, `x ${JSON.stringify(opts)}`)
      assert.ok(b.y - b.r >= 14 && b.y + b.r <= g.sheetH - 14, `y ${JSON.stringify(opts)}`)
    }
  }
})
test('a long test flows to a second page and keeps numbering', () => {
  const l = buildSheet({ school: {}, test: mk([P('mc', 100)]), opts: { paper: 'letter' } })
  assert.ok(l.pages.length >= 2)
  assert.equal(new Set(l.pages.flatMap((p) => p.bubbles.map((b) => b.n))).size, 100)
})
test('key sheet fills the key, leaves void and empty items open', () => {
  const t = mk([P('mc', 5, { choices: 3 })], { key: ['A', 'B', 'C', '', 'A'], special: { 5: 'void' } })
  const l = buildSheet({ school: {}, test: t, opts: {}, mode: 'key' })
  const filled = l.pages[0].els.filter((e) => e.t === 'circle' && e.fill !== 'none').length
  assert.equal(filled, 3)
  const blank = buildSheet({ school: {}, test: t, opts: {} })
  assert.equal(blank.pages[0].els.filter((e) => e.t === 'circle' && e.fill !== 'none').length, 0)
})
test('header: no letterhead when off, no instructions when off, parent line when on', () => {
  const t = mk([P('mc', 5)])
  const text = (o) => buildSheet({ school: { schoolName: 'Sample School' }, test: t, opts: o }).pages[0].els.filter((e) => e.t === 'text').map((e) => e.text).join('|')
  assert.match(text({}), /Sample School/)
  assert.doesNotMatch(text({ letterhead: false }), /Sample School/)
  assert.match(text({}), /Shade the circle/)
  assert.doesNotMatch(text({ instructions: false }), /Shade the circle/)
  assert.match(text({ parentSign: true }), /signature/)
  assert.match(text({}), /\/ 5/)
})
test('bubble size: bigger bubbles, fewer per row, nothing leaves the margin, numbers stay', () => {
  assert.equal(cleanPrint({}).bubble, 1)
  assert.equal(cleanPrint({ bubble: 7 }).bubble, 1)
  assert.equal(bubbleDiameter(1), 4.2); assert.equal(bubbleDiameter(1.4), 5.9)
  const t = mk([P('mc', 50), P('pool', 10, { tagStyle: 'numbers', poolSize: 10 })])
  const radius = (bubble) => buildSheet({ school: {}, test: t, opts: { bubble } }).pages[0].bubbles[0].r
  assert.ok(radius(0.85) < radius(1) && radius(1) < radius(1.2) && radius(1.2) < radius(1.4))
  for (const paper of ['a4', 'letter', 'long']) for (const bubble of [0.85, 1, 1.2, 1.4]) {
    const g = pageGeometry({ paper })
    const l = buildSheet({ school: { schoolName: 'S' }, test: t, opts: { paper, bubble } })
    const all = l.pages.flatMap((p) => p.bubbles)
    assert.equal(new Set(all.map((b) => b.n)).size, 60, `${paper} ${bubble}`)
    for (const b of all) assert.ok(b.x - b.r >= 14 - 0.01 && b.x + b.r <= g.sheetW - 14 + 0.01 && b.y + b.r <= g.sheetH - 14, `${paper} ${bubble}`)
  }
  // no two bubbles of one item touch
  const one = buildSheet({ school: {}, test: mk([P('mc', 5)]), opts: { bubble: 1.4 } }).pages[0].bubbles.filter((b) => b.n === 1)
  assert.ok(one[1].x - one[0].x > 2 * one[0].r)
})
test('copies and physical pages', () => {
  const l = buildSheet({ school: {}, test: mk([P('mc', 10)]), opts: {} })
  assert.equal(physicalPages(l, 5, 1).length, 5)
  assert.equal(physicalPages(l, 5, 2).length, 3)
  assert.equal(physicalPages(l, 5, 4).length, 2)
  assert.equal(clampCopies(0), 1); assert.equal(clampCopies(999), 200); assert.equal(clampCopies('x'), 1)
})
test('errors and text fitting', () => {
  assert.match(printError(null), /Choose/)
  assert.equal(printError(mk([P('mc', 5)])), '')
  assert.ok(fitText('A very long school name that cannot fit in the space', 30, 4).endsWith('…'))
})
