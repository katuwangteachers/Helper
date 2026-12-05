import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { buildSheet, pageGeometry, physicalPages, DEFAULT_PRINT } from '../lib/sheet.js'
import { winAnsi, textWidth, sheetPdf, docxFromPages, distinctGroups, exportFileName } from '../lib/exportSheet.js'
import { openZip } from '../lib/zip.js'

const school = { schoolName: 'Sta. Ines Integrated High School', schoolYear: '2026-2027' }
const mk = (parts = 1) => {
  const t = emptyTest('c1', '2026-2027', '2')
  t.id = 'test_abc123xyz'; t.title = 'Term 2 Examination'
  t.parts = Array.from({ length: parts }, () => ({ ...emptyPart('mc'), count: 50 }))
  return t
}

test('winAnsi keeps Latin letters, maps dots and dashes, replaces the rest', () => {
  assert.deepEqual(winAnsi('Añ·–'), [65, 0xf1, 0xb7, 0x96])
  assert.deepEqual(winAnsi('日'), [63])
})
test('textWidth uses Helvetica widths', () => {
  assert.equal(Math.round(textWidth('A', 1000)), 667)
  assert.ok(textWidth('Hello', 10, true) > textWidth('Hello', 10, false))
})

for (const arrange of ['single', 'side', 'grid']) {
  test(`PDF ${arrange}: valid file, right page count`, async () => {
    const opts = { ...DEFAULT_PRINT, arrange }
    const t = mk(), geo = pageGeometry(opts)
    const layout = buildSheet({ school, test: t, opts })
    const groups = physicalPages(layout, 5, geo.perPage)
    const bytes = await sheetPdf({ layout, groups, geo, title: 'x' })
    const s = Buffer.from(bytes).toString('latin1')
    assert.ok(s.startsWith('%PDF-1.5'))
    assert.ok(s.trimEnd().endsWith('%%EOF'))
    assert.match(s, new RegExp(`/Count ${groups.length} `))
    // startxref points at the xref table
    const at = Number(/startxref\n(\d+)/.exec(s)[1])
    assert.equal(s.slice(at, at + 4), 'xref')
  })
}

test('distinctGroups draws identical pages once', () => {
  const opts = DEFAULT_PRINT, geo = pageGeometry(opts)
  const layout = buildSheet({ school, test: mk(), opts })
  const groups = physicalPages(layout, 10, geo.perPage)
  const { list, order } = distinctGroups(layout, groups)
  assert.equal(list.length, layout.pages.length)
  assert.equal(order.length, groups.length)
})

test('Word file: zip with one picture reference per page and landscape flag', async () => {
  const png = new Uint8Array([137, 80, 78, 71])
  const z = openZip(docxFromPages({ pngs: [png], order: [0, 0, 0], pageW: 297, pageH: 210, title: 'T & T' }))
  assert.ok(z.has('word/document.xml') && z.has('word/media/sheet1.png') && z.has('[Content_Types].xml'))
  const doc = await z.text('word/document.xml')
  assert.equal((doc.match(/<wp:anchor /g) || []).length, 3)
  assert.equal((doc.match(/<w:pageBreakBefore\/>/g) || []).length, 2)
  assert.match(doc, /w:orient="landscape"/)
  assert.match(await z.text('docProps/core.xml'), /T &amp; T/)
})

test('file names are safe', () => {
  assert.equal(exportFileName('Math: 9/10?', 'pdf', false), 'Answer sheets - Math 9 10.pdf')
  assert.equal(exportFileName('', 'docx', true), 'Key sheet - Answer sheets.docx')
})
