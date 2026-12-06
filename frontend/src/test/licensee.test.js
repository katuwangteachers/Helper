// plan "devlock" S6: the name on the license is printed on sheets, reports and Excel exports.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildSheet, buildBatch, marks } from '../lib/sheet.js'
import { docXlsx } from '../lib/reportDoc.js'
import { readXlsx } from '../lib/xlsx.js'
import { emptyTest } from '../lib/tests.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')
const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'
t.parts = [{ id: 'p', type: 'mc', count: 5, points: 1, choices: 4, tagStyle: 'letters' }]; t.key = ['A', 'B', 'C', 'D', 'A']
const texts = (lay) => lay.pages.flatMap((p) => p.els.filter((e) => e.t === 'text').map((e) => e.text))

test('the sheet footer carries the licensee on every page', () => {
  const lay = buildSheet({ school: {}, test: t, cls: null, opts: undefined, licensee: 'Maria Santos' })
  for (const pg of lay.pages) assert.ok(pg.els.some((e) => e.t === 'text' && e.text === 'Licensed to: Maria Santos'))
})
test('no licensee, no line (Free copy, tests, old callers)', () => {
  const lay = buildSheet({ school: {}, test: t, cls: null, opts: undefined })
  assert.ok(!texts(lay).some((x) => /Licensed to/.test(x)))
})
test('a very long name is shortened to the page width and stays below the bubbles', () => {
  const lay = buildSheet({ school: {}, test: t, cls: null, opts: undefined, licensee: 'X'.repeat(200) })
  const e = lay.pages[0].els.find((x) => x.t === 'text' && /^Licensed to/.test(x.text))
  assert.ok(e.text.length < 190 && e.text.endsWith('…'))
  const lowest = Math.max(...lay.pages[0].bubbles.map((b) => b.y + b.r))
  assert.ok(e.y > lowest + 2)
  assert.ok(e.y < lay.h)
})
test('buildBatch passes the licensee to every sheet', () => {
  const b = buildBatch({ school: {}, test: t, cls: null, opts: undefined, copies: 2, licensee: 'Ana' })
  assert.ok(b.layout.pages.every((pg) => pg.els.some((e) => e.text === 'Licensed to: Ana')))
})
test('Excel report export ends with the licensee line', async () => {
  const doc = { title: 'REPORT', lines: [], sections: [{ heading: 'T', head: ['a'], rows: [[1]] }] }
  const rows = async (lic) => (await readXlsx(new Uint8Array(docXlsx(doc, lic))))[0].rows.map((r) => r.map((x) => String(x ?? '')))
  const withName = await rows('Maria'); assert.equal(withName[withName.length - 1][0], 'Licensed to: Maria')
  assert.ok(!(await rows('')).some((r) => /Licensed to/.test(r[0])))
})
test('the print page and the report parts are wired to the license', () => {
  assert.match(read('pages/PrintPage.jsx'), /useTier\(\)\.st\?\.licensee\?\.name/)
  assert.match(read('components/ReportPrint.jsx'), /<LicenseeLine \/>/)
  assert.match(read('components/ReportSheets.jsx'), /<LicenseeLine \/>/)
  assert.match(read('components/LicenseeLine.jsx'), /Licensed to: \{name\}/)
})
