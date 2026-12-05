import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPackage, packageWorkbook } from '../lib/resultsPackage.js'
import { addCheckedSheets, checkedImagesZip, checkedRows, CHECKED_NAME, PICTURES_NAME } from '../lib/checkedXlsx.js'
import { readXlsx } from '../lib/xlsx.js'
import { openZip } from '../lib/zip.js'
import { emptyTest } from '../lib/tests.js'
import { picRecord } from '../lib/sheetPics.js'

const N = 6
const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'; t.subject = 'Math'
t.parts = [{ id: 'p', type: 'mc', count: N, points: 1, choices: 4, tagStyle: 'letters' }]
t.key = Array(N).fill('A')
const learners = Array.from({ length: 3 }, (_, i) => ({ id: `l${i + 1}`, classId: 'c1', lastName: `L${i + 1}`, firstName: 'X', middleName: '', lrn: `10${i}`, sex: 'M' }))
const paper = (id, right) => { const answers = {}; for (let n = 1; n <= N; n++) answers[n] = { a: n <= right ? 'A' : 'B', st: 'ok', ok: n <= right }; return { id: `sc_t1_${id}`, testId: 't1', learnerId: id, set: '', score: right, total: N, status: 'ok', pages: { 1: { score: right, total: N } }, answers } }
const records = [paper('l1', 6), paper('l2', 4), { id: 'sc_t1_l3', testId: 't1', learnerId: 'l3', manual: true, score: 3, total: 6, answers: {} }]
const school = { schoolName: 'Sample ES', logo: '' }
const bubbles = Array.from({ length: N }, (_, i) => ({ n: i + 1, tag: 'A', x: 20, y: 20 + i * 10, r: 2.1 }))
const pics = [picRecord({ test: t, learner: learners[0], page: 1, bubbles, img: 'x', w: 840, h: 1188 })]
const fakeRender = async () => ({ bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), w: 840, h: 1188 })

test('rows: only read sheets, in class order, with their pictures', async () => {
  const rows = await checkedRows({ test: t, records, learners, pics, render: fakeRender })
  assert.deepEqual(rows.map((r) => r.learner.id), ['l1', 'l2'])
  assert.equal(rows[0].pics.length, 1); assert.equal(rows[1].pics.length, 0)
})

test('added to a package: the old sheets stay, two new ones follow, answers are written', async () => {
  const pkg = buildPackage({ test: t, learners, records, pass: 75 })
  const base = packageWorkbook({ pkg, school, test: t, cls: null })
  const before = (await readXlsx(base)).map((s) => s.name)
  const rows = await checkedRows({ test: t, records, learners, pics, render: fakeRender })
  const out = await addCheckedSheets(base, { school, test: t, cls: null, rows })
  const sheets = await readXlsx(out)
  assert.deepEqual(sheets.map((s) => s.name), [...before, CHECKED_NAME, PICTURES_NAME])
  const rs = sheets.find((s) => s.name === CHECKED_NAME).rows
  const l2 = rs.find((r) => r && r[1] === 'L2, X')
  assert.equal(l2[3], '4'); assert.equal(l2[5], '4'); assert.equal(l2[6], '2') // score, right, wrong
  assert.deepEqual(l2.slice(9), ['A', 'A', 'A', 'A', 'B', 'B'])
  assert.ok(!rs.some((r) => r && r[1] === 'L3, X'), 'a typed score has no sheet')
  const z = openZip(out)
  assert.ok(z.names.some((n) => /^xl\/media\/chk\d+_1\.jpg$/.test(n))); assert.ok(z.names.some((n) => n.startsWith('xl/drawings/drawing')))
  assert.match(await z.text('[Content_Types].xml'), /Extension="jpg"/)
})

test('on its own: a workbook with just the two sheets; nothing to add returns the same bytes', async () => {
  const rows = await checkedRows({ test: t, records, learners, pics, render: fakeRender })
  const sheets = await readXlsx(await addCheckedSheets(null, { school, test: t, cls: null, rows }))
  assert.deepEqual(sheets.map((s) => s.name), [CHECKED_NAME, PICTURES_NAME])
  const only = await checkedRows({ test: t, records, learners, pics: [], render: fakeRender })
  assert.deepEqual((await readXlsx(await addCheckedSheets(null, { school, test: t, cls: null, rows: only }))).map((s) => s.name), [CHECKED_NAME])
  const same = new Uint8Array([1, 2, 3]); assert.equal(await addCheckedSheets(same, { school, test: t, cls: null, rows: [] }), same)
})

test('ZIP of pictures: one jpg per sheet, named by number, learner and score; none when no pictures', async () => {
  const rows = await checkedRows({ test: t, records, learners, pics, render: fakeRender })
  const z = openZip(checkedImagesZip(rows))
  assert.deepEqual(z.names, ['01 L1, X - 6 of 6.jpg'])
  assert.equal(checkedImagesZip(await checkedRows({ test: t, records, learners, pics: [], render: fakeRender })), null)
})
