import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildPackage } from '../lib/resultsPackage.js'
import { packageFromTemplate, mergeStyles } from '../lib/resultsTemplate.js'
import { readXlsx } from '../lib/xlsx.js'
import { openZip } from '../lib/zip.js'
import { emptyTest } from '../lib/tests.js'

const TEMPLATE = new Uint8Array(readFileSync(new URL('../templates/TR.xlsx', import.meta.url)))
const N = 10
const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'; t.subject = 'Math'
t.parts = [{ id: 'p', type: 'mc', count: N, points: 1, choices: 4, tagStyle: 'letters' }]
t.key = Array(N).fill('A')
t.competencies = [{ id: 'k1', name: 'Adds numbers', code: 'M1-a', level: '', items: '1-5' }, { id: 'k2', name: 'Solves problems', code: 'M1-b', level: '', items: '6-10' }]
const learners = Array.from({ length: 8 }, (_, i) => ({ id: `l${i + 1}`, classId: 'c1', lastName: `L${i + 1}`, firstName: 'X', middleName: '', lrn: `10${i}`, sex: i % 2 ? 'F' : 'M' }))
const paper = (id, right) => { const answers = {}; for (let n = 1; n <= N; n++) answers[n] = { a: n <= right ? 'A' : 'B', st: 'ok', ok: n <= right }; return { id: `sc_t1_${id}`, testId: 't1', learnerId: id, score: right, total: N, answers, complete: true, status: 'ok' } }
const records = [10, 9, 8, 7, 6, 5, 3].map((r, i) => paper(`l${i + 1}`, r))
const school = { schoolName: 'Sample ES', division: 'Rizal', region: 'Region IV-A', teacherName: 'Ana Cruz', designation: '', logo: '' }
const pkg = buildPackage({ test: t, learners, records, pass: 75 })

test('the template is filled and four sheets follow it', async () => {
  const sheets = await readXlsx(await packageFromTemplate(TEMPLATE, { pkg, school, test: t, cls: null, head: 'Ben Reyes' }))
  assert.deepEqual(sheets.map((s) => s.name), ['CORRECT RESPONSE', 'STUDENTS RAW SCORES', 'PASSING AND SCORE SPREAD', 'ITEM ANALYSIS', 'COMPETENCY FOLLOW-UP'])
  const rows = sheets[0].rows
  const cell = (ref) => { const col = [...ref.match(/[A-Z]+/)[0]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1; return (rows[Number(ref.match(/\d+/)[0]) - 1] || [])[col] }
  assert.equal(cell('K19'), '10'); assert.equal(cell('K22'), '7'); assert.equal(cell('J9'), 'SAMPLE ES'); assert.equal(cell('J63'), 'BEN REYES')
  assert.equal(cell('B53'), '10') // score 10 is on row 63 - 10
  assert.equal(cell('C53'), '1'); assert.match(cell('G53'), /Mastered/)
  assert.equal(cell('C64'), '7'); assert.equal(cell('D64'), cell('E64'))
  assert.equal(cell('I83'), 'M1-a Adds numbers') // learning competency in its own column, first of the two rows
  assert.equal(cell('I84'), 'M1-b Solves problems')
})

test('styles of the extra sheets are appended after the template styles', () => {
  const base = openZip(TEMPLATE)
  return base.text('xl/styles.xml').then((x) => { const m = mergeStyles(x, '<styleSheet><fonts count="1"><font><sz val="9"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border><left/></border></borders><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0"><alignment/></xf></cellXfs></styleSheet>')
    assert.equal(m.xf, 80); assert.match(m.xml, /<cellXfs count="82"/); assert.match(m.xml, /<fonts count="30"/); assert.match(m.xml, /fontId="29"/) })
})
