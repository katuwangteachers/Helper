// checkprint S1: printing the checked answer sheets 1, 2 or 4 on a page.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { printItems, fitBox, cleanCheckedPrint } from '../lib/checkedPrint.js'
import { pageGeometry, chunkPages } from '../lib/sheet.js'
import { FIL } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const list = [{ id: 'r1', learnerId: 'a' }, { id: 'r2', learnerId: 'b' }, { id: 'r3', learnerId: 'c' }]
const pics = [{ id: 'p1', learnerId: 'a', page: 2 }, { id: 'p0', learnerId: 'a', page: 1 }, { id: 'p3', learnerId: 'b', page: 1 }]

test('printItems keeps class order then page order and skips a sheet without a picture', () => {
  assert.deepEqual(printItems({ list, pics }).map((x) => x.pic.id), ['p0', 'p1', 'p3'])
  assert.deepEqual(printItems({ list, pics, ids: new Set(['b']) }).map((x) => x.pic.id), ['p3'])
  assert.deepEqual(printItems({ list: [], pics }), [])
})

test('1, 2 and 4 sheets on a page give 1, 2 and 4 cells, and the pages follow', () => {
  const items = printItems({ list, pics })
  for (const [arrange, per, pages] of [['single', 1, 3], ['side', 2, 2], ['grid', 4, 1]]) {
    const geo = pageGeometry({ paper: 'a4', arrange })
    assert.equal(geo.perPage, per); assert.equal(geo.cells.length, per)
    assert.equal(chunkPages(items, geo.perPage).length, pages)
  }
  assert.ok(pageGeometry({ paper: 'a4', arrange: 'side' }).pageW > pageGeometry({ paper: 'a4', arrange: 'side' }).pageH) // 2 up turns the page
})

test('fitBox keeps the picture shape and stays inside its cell', () => {
  const geo = pageGeometry({ paper: 'a4', arrange: 'grid' }), c = geo.cells[3]
  const b = fitBox(c, geo.sheetW, geo.sheetH, 840, 1188) // an A4 picture
  assert.ok(Math.abs(b.w / b.h - 840 / 1188) < 0.01)
  assert.ok(b.x >= c.x - 0.01 && b.y >= c.y - 0.01)
  assert.ok(b.x + b.w <= c.x + geo.sheetW * c.s + 0.01 && b.y + b.h <= c.y + geo.sheetH * c.s + 0.01)
  const wide = fitBox({ x: 0, y: 0, s: 1 }, 210, 297, 1000, 500) // a picture of another shape is centred, not stretched
  assert.equal(wide.w, 210); assert.ok(wide.y > 0)
})

test('cleanCheckedPrint knows only real choices and starts from the Print page paper', () => {
  assert.deepEqual(cleanCheckedPrint(null, 'letter'), { paper: 'letter', arrange: 'single', rings: true, score: true })
  assert.equal(cleanCheckedPrint({ arrange: 'x', paper: 'y' }, 'zz').paper, 'a4')
  assert.equal(cleanCheckedPrint({ arrange: 'grid', rings: false }).arrange, 'grid')
  assert.equal(cleanCheckedPrint({ rings: false }).rings, false)
})

test('the viewer opens the print preview and every new text has Filipino', () => {
  const v = rd('components/CheckedSheetsDialog.jsx'), d = rd('components/CheckedPrintDialog.jsx')
  assert.match(v, /import CheckedPrintDialog from '\.\/CheckedPrintDialog\.jsx'/)
  assert.match(v, /<CheckedPrintDialog test=\{test\} list=\{list\} pics=\{pics\}/)
  assert.match(d, /pageGeometry\(\{ paper: opt\.paper, arrange: opt\.arrange \}\)/)
  for (const k of [...d.matchAll(/(?:tr|fmt)\('([^']+)'/g)].map((m) => m[1])) assert.notEqual(FIL[k], undefined, k)
})
