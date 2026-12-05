import test from 'node:test'
import assert from 'node:assert/strict'
import { trSheet } from '../lib/trSheet.js'
import { trWorkbook, trGrids, SHEET1 } from '../lib/trXlsx.js'
import { readXlsx } from '../lib/xlsx.js'
import { openZip } from '../lib/zip.js'
import { emptyTest } from '../lib/tests.js'

const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'
t.parts = [{ id: 'p', type: 'mc', count: 5, points: 1, choices: 4, tagStyle: 'letters' }]
t.key = Array(5).fill('A')
const learners = [1, 2, 3].map((i) => ({ id: `l${i}`, lastName: `L${i}`, firstName: 'X', middleName: '' }))
const paper = (id, right) => { const answers = {}; for (let n = 1; n <= 5; n++) answers[n] = { a: n <= right ? 'A' : 'B', st: 'ok', ok: n <= right }; return { id: `sc_t1_${id}`, testId: 't1', learnerId: id, score: right, total: 5, answers, pages: {} } }
const sheet = trSheet({ test: t, learners, records: [paper('l1', 5), paper('l2', 3), paper('l3', 3)] })
const school = { schoolName: 'Sample ES', address: 'Town', teacherName: 'Ana Cruz', designation: '', logo: '' }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

test('workbook reads back with the ladder, totals and signatories', async () => {
  const bytes = trWorkbook({ sheet, school, test: t, cls: null, head: 'Ben Reyes' })
  const sheets = await readXlsx(bytes)
  assert.equal(sheets[0].name, SHEET1)
  const rows = sheets[0].rows
  const ladder = rows.filter((r) => r && /^\d+$/.test(r[0]) && r[1] !== undefined)
  assert.equal(ladder.length, 6)                       // 5..0
  assert.deepEqual(ladder[0].slice(0, 3), ['5', '1', '5'])
  assert.deepEqual(ladder[2].slice(0, 3), ['3', '2', '6'])
  const total = rows.find((r) => r && r[0] === 'TOTAL')
  assert.deepEqual(total.slice(1, 4), ['3', '11', '11'])   // Score total equals Correct Response total
  const flat = rows.flat()
  assert.ok(flat.includes('ANA CRUZ') && flat.includes('BEN REYES') && flat.includes('Subject Teacher'))
  assert.equal(sheets[1].rows.find((r) => r && r[0] === 'TOTAL')[2], '3')
})

test('seal is added only when the School page has a PNG logo', async () => {
  const none = openZip(trWorkbook({ sheet, school, test: t, cls: null, head: '' }))
  assert.equal(none.has('xl/media/seal.png'), false)
  const withSeal = openZip(trWorkbook({ sheet, school: { ...school, logo: PNG }, test: t, cls: null, head: '' }))
  assert.equal(withSeal.has('xl/media/seal.png'), true)
  assert.ok((await withSeal.text('xl/worksheets/sheet1.xml')).includes('<drawing r:id="rId1"/>'))
  assert.ok((await withSeal.text('[Content_Types].xml')).includes('Extension="png"'))
})

test('typed scores leave the correct-response column empty', () => {
  const s = trSheet({ test: t, learners, records: [{ id: 'x', testId: 't1', learnerId: 'l1', score: 4, total: 5, manual: true, answers: {}, absent: '' }] })
  const g = trGrids({ sheet: s, school, test: t, cls: null, head: '' })
  assert.equal(g.s1.rows[g.ladderStart][3].v, '')
})
