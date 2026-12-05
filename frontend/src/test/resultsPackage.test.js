import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPackage, packageGrids, packageWorkbook, PACKAGE_TABS } from '../lib/resultsPackage.js'
import { readXlsx } from '../lib/xlsx.js'
import { openZip } from '../lib/zip.js'
import { emptyTest } from '../lib/tests.js'

const N = 10
const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'; t.subject = 'Math'
t.parts = [{ id: 'p', type: 'mc', count: N, points: 1, choices: 4, tagStyle: 'letters' }]
t.key = Array(N).fill('A')
t.competencies = [{ id: 'k1', name: 'Adds numbers', code: 'M1-a', level: '', items: '1-5' }, { id: 'k2', name: 'Solves problems', code: 'M1-b', level: '', items: '6-10' }]
const learners = Array.from({ length: 8 }, (_, i) => ({ id: `l${i + 1}`, classId: 'c1', lastName: `L${i + 1}`, firstName: 'X', middleName: '', lrn: `10${i}`, sex: i % 2 ? 'F' : 'M' }))
const paper = (id, right) => { const answers = {}; for (let n = 1; n <= N; n++) answers[n] = { a: n <= right ? 'A' : 'B', st: 'ok', ok: n <= right }; return { id: `sc_t1_${id}`, testId: 't1', learnerId: id, score: right, total: N, answers, pages: {} } }
const records = [10, 9, 8, 7, 6, 5, 3].map((r, i) => paper(`l${i + 1}`, r)) // l8 has no paper
const school = { schoolName: 'Sample ES', division: 'Rizal', region: 'IV-A', teacherName: 'Ana Cruz', designation: '', logo: '' }
const pkg = buildPackage({ test: t, learners, records, pass: 75 })

test('five tabs, five sheets, in the order asked', async () => {
  assert.deepEqual(PACKAGE_TABS.map((x) => x.label), ['Students raw scores', 'Correct responses', 'MPS', 'Item analysis', 'Competencies analysis'])
  const sheets = await readXlsx(packageWorkbook({ pkg, school, test: t, cls: null, head: 'Ben Reyes' }))
  assert.deepEqual(sheets.map((s) => s.name), PACKAGE_TABS.map((x) => x.sheet))
})

test('raw scores list every learner with score, percent and remark', async () => {
  const rows = (await readXlsx(packageWorkbook({ pkg, school, test: t, cls: null })))[0].rows
  const first = rows.find((r) => r && r[1] === 'L1, X')
  assert.ok(first, 'learner row')
  assert.equal(first[4], '10'); assert.equal(first[6], '100')
  assert.equal(rows.find((r) => r && r[1] === 'L8, X')[8], 'No score yet')
})

test('correct response ladder totals match (score x freq = correct responses)', async () => {
  const rows = (await readXlsx(packageWorkbook({ pkg, school, test: t, cls: null })))[1].rows
  const total = rows.find((r) => r && r[0] === 'TOTAL')
  assert.equal(total[2], total[3]); assert.equal(total[1], '7')
})

test('MPS sheet has the computation and the seven mastery levels', async () => {
  const rows = (await readXlsx(packageWorkbook({ pkg, school, test: t, cls: null })))[2].rows
  assert.ok(rows.find((r) => r && r[0] === 'Mean Percentage Score'))
  assert.equal(rows.filter((r) => r && /Mastery$|^Mastered$/.test(r[0] || '')).length >= 7, true)
  assert.equal(rows.find((r) => r && r[0] === 'TOTAL')[2], '7')
})

test('item analysis lists every item; competencies sheet lists both competencies', async () => {
  const s = await readXlsx(packageWorkbook({ pkg, school, test: t, cls: null }))
  assert.equal(s[3].rows.filter((r) => r && /^\d+$/.test(r[0]) && r[1] === 'A').length, N)
  const flat = s[4].rows.flat()
  assert.ok(flat.includes('M1-a Adds numbers') && flat.includes('M1-b Solves problems'))
})

test('no scores at all still builds five sheets', async () => {
  const empty = buildPackage({ test: t, learners, records: [], pass: 75 })
  assert.equal(packageGrids({ pkg: empty, school, test: t, cls: null }).length, 5)
  assert.equal((await readXlsx(packageWorkbook({ pkg: empty, school, test: t, cls: null }))).length, 5)
})

test('seal goes on every sheet when the School page has a PNG', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  const z = openZip(packageWorkbook({ pkg, school: { ...school, logo: PNG }, test: t, cls: null }))
  assert.equal(z.has('xl/media/seal.png'), true)
  for (let i = 1; i <= 5; i++) assert.equal(z.has(`xl/drawings/drawing${i}.xml`), true)
})
