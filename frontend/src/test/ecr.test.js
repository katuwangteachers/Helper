import test from 'node:test'
import assert from 'node:assert/strict'
import * as E from '../lib/ecr.js'
import { termTable, finalTable, groupTable } from '../lib/ecrSheet.js'
import { ecrWorkbook, colName } from '../lib/ecrXlsx.js'
import { openZip } from '../lib/zip.js'
import { emptyTest } from '../lib/tests.js'

const base = (grade = '8', subject = 'Mathematics') => E.cleanRecord(null, { classId: 'c1', subject, grade })
const col = (r, comp, i, hps, term = '1') => E.setColumn(r, term, comp, i, { hps }).rec
const put = (r, lid, key, v, term = '1') => E.setScore(r, term, lid, key, String(v))
const none = new Map()
const L = (id, sex = 'M') => ({ id, classId: 'c1', lastName: id.toUpperCase(), firstName: 'X', sex })
// WW 18/20 + 22/30 = 80%; PT 45/50 = 90%; exams 20/25, 21/30, 40/50 -> 80x.3 + 70x.3 + 80x.4 = 77%
function filled(term = '1', r = base()) {
  for (const [c, i, h] of [['ww', 0, 20], ['ww', 1, 30], ['pt', 0, 50], ['ex', 0, 25], ['ex', 1, 30], ['ex', 2, 50]]) r = col(r, c, i, h, term)
  for (const [k, v] of [['ww0', 18], ['ww1', 22], ['pt0', 45], ['ex0', 20], ['ex1', 21], ['ex2', 40]]) r = put(r, 'a', k, v, term)
  return r
}

test('weights by subject and grade', () => {
  assert.deepEqual(base().weights, [20, 50, 30])
  assert.deepEqual(base('5', 'EPP').weights, [20, 60, 20])
  assert.deepEqual(base('9', 'TLE').weights, [20, 60, 20])
  assert.deepEqual(base('7', 'MAPEH').weights, [20, 60, 20])
  assert.equal(E.guessPreset('9', 'Values Education'), 'gmrc'); assert.equal(E.guessPreset('4', 'GMRC'), 'gmrc')
  assert.equal(E.guessPreset('11', 'General Mathematics'), 'shs-core')
  assert.equal(E.guessPreset('12', 'Work Immersion'), 'shs-immersion')
  assert.equal(E.guessPreset('12', 'Bakery Operation'), 'shs-techpro')
  assert.equal(E.guessPreset('12', 'Sports Coaching'), 'shs-sports')
  for (const p of E.PRESETS) { assert.equal(E.weightError(p.weights), ''); assert.equal(p.weights.length, E.LAYOUTS[E.layoutOf(p.id)].length); assert.equal(E.weightError(p.split), '') }
  assert.ok(E.weightError([20, 50, 20])); assert.ok(E.weightError(['', 50, 50]))
  assert.equal(base('8').terms['1'].cols.ww.length, 5); assert.equal(base('11').terms['1'].cols.pt.length, 10)
  assert.ok(E.isDescriptiveGrade('K')); assert.ok(E.isDescriptiveGrade('1')); assert.ok(!E.isDescriptiveGrade('2'))
})

test('transmutation edges, descriptors, zero-based from 2027', () => {
  const y = '2026-2027'
  for (const [x, g] of [[100, 100], [99.5, 100], [99.49, 99], [70, 75], [69.99, 74], [71.18, 76], [4.68, 61], [4.67, 60], [0, 60]]) assert.equal(E.termGrade(x, y), g, String(x))
  assert.equal(E.ADJUSTED_ROWS.length, 41)
  assert.equal(E.termGrade(81.5, '2027-2028'), 82); assert.equal(E.termGrade(12, '2027-2028'), 60); assert.equal(E.termGrade(null, y), null)
  assert.deepEqual([90, 89, 79, 74, 64].map(E.descriptorOf), ['Advancing', 'Benchmarking', 'Connecting', 'Developing', 'Emerging'])
})

test('a term row: total, percentage, weighted score, initial and term grade', () => {
  const r = filled()
  const row = E.computeRow(r, '1', 'a', none, none, '2026-2027')
  assert.deepEqual([row.parts.ww.total, row.parts.ww.ps, row.parts.ww.ws], [40, 80, 16])
  assert.deepEqual([row.parts.pt.ps, row.parts.pt.ws], [90, 45])
  assert.deepEqual([row.parts.ex.ps, row.parts.ex.ws], [77, 23.1])
  assert.equal(row.initial, 84.1); assert.equal(row.grade, 86); assert.equal(row.descriptor, 'Benchmarking')
})

test('no grade until every component has a score; a blank counts as 0 once the component has one', () => {
  let r = col(col(col(base(), 'ww', 0, 10), 'pt', 0, 10), 'ex', 2, 10)
  r = put(r, 'a', 'ww0', 10); r = put(r, 'a', 'pt0', 10)
  assert.equal(E.computeRow(r, '1', 'a', none, none, '2026').grade, null)
  r = put(r, 'a', 'ex2', 10)
  assert.equal(E.computeRow(r, '1', 'a', none, none, '2026').initial, 100) // only TE set up so far
  r = col(r, 'ww', 1, 10)
  assert.equal(E.computeRow(r, '1', 'a', none, none, '2026').parts.ww.ps, 50)
  assert.deepEqual(E.missingParts(r, '1', none), ['ST1, ST2'])
  assert.equal(E.missingParts(base(), '1', none).length, 3)
})

test('column checks: scores cannot pass the highest possible score', () => {
  assert.ok(E.entryError('11', 10)); assert.ok(E.entryError('x', 10)); assert.ok(E.entryError('-1', 10))
  assert.equal(E.entryError('', 10), ''); assert.equal(E.entryError('7,5', 10), '')
  let r = put(col(base(), 'ww', 0, 20), 'a', 'ww0', 18)
  assert.ok(E.setColumn(r, '1', 'ww', 0, { hps: '15' }).error)
  assert.ok(E.setColumn(r, '1', 'ww', 0, { hps: '' }).error)
  assert.ok(E.setColumn(r, '1', 'ww', 0, { hps: '0' }).error)
  assert.equal(E.setColumn(r, '1', 'ww', 0, { hps: '18', title: 'Quiz' }).rec.terms['1'].cols.ww[0].title, 'Quiz')
  r = E.clearColumn(r, '1', 'ww', 0)
  assert.deepEqual(r.terms['1'].scores, {}); assert.equal(r.terms['1'].cols.ww[0].hps, '')
  assert.deepEqual(put(put(r, 'a', 'ww0', 3), 'a', 'ww0', '').terms['1'].scores, {})
})

test('linked tests: placed by name, absent counts 0, excused is left out', () => {
  const mk = (id, title, subject = 'Mathematics') => ({ ...emptyTest('c1', '2026-2027'), id, title, subject, term: '1', parts: [{ id: 'p', type: 'mc', count: 10, points: 1, choices: 4 }] })
  const tests = [mk('t4', 'Quiz in Science', 'Science'), mk('t3', 'Term Examination'), mk('t2', 'Summative Test 1'), mk('t1', 'Quiz 1')]
  const byId = new Map(tests.map((t) => [t.id, t]))
  const { rec, left } = E.placeTests(base(), '1', tests)
  assert.equal(left, 0)
  const c = rec.terms['1'].cols
  assert.deepEqual([c.ww[0].testId, c.ex[0].testId, c.ex[2].testId], ['t1', 't2', 't3'])
  assert.equal(E.freeTests(rec, '1', tests).length, 0)
  let r = col(col(rec, 'ww', 1, 10), 'pt', 0, 10)
  r = put(put(r, 'a', 'ww1', 5), 'a', 'pt0', 10)
  const scores = new Map([['t1|a', { absent: 'absent', score: null }], ['t2|a', { score: 8 }], ['t3|a', { score: 8 }]])
  assert.equal(E.computeRow(r, '1', 'a', byId, scores, '2026').parts.ww.ps, 25)
  scores.set('t1|a', { absent: 'excused', score: null })
  assert.equal(E.computeRow(r, '1', 'a', byId, scores, '2026').parts.ww.ps, 50)
  assert.equal(E.columnHps({ testId: 'gone' }, byId), 0)
})

test('final grade: average of the terms the subject runs', () => {
  let r = filled('1'); r = filled('2', r)
  let f = E.finalRows(r, [L('a')], none, none, '2026-2027')[0]
  assert.deepEqual(f.terms, [86, 86, null]); assert.equal(f.grade, null)
  r = { ...r, termsUsed: ['1', '2'] }
  f = E.finalRows(r, [L('a')], none, none, '2026-2027')[0]
  assert.equal(f.grade, 86); assert.equal(f.remarks, 'Passed')
})

test('saved record keeps custom weights and survives cleaning', () => {
  let r = { ...filled(), preset: 'custom', weights: [30, 40, 30] }
  const back = E.cleanRecord(JSON.parse(JSON.stringify(r)), { classId: 'c1', subject: 'Mathematics', grade: '8' })
  assert.deepEqual(back.weights, [30, 40, 30]); assert.equal(back.terms['1'].scores.a.ww0, 18)
  assert.equal(E.ecrId('c1', 'Araling Panlipunán (AP)'), 'ecr:c1:araling-panlipunan-ap')
})

test('tables and the Excel file', async () => {
  const r = filled()
  const args = { rec: r, term: '1', learners: [L('a'), L('b', 'F')], testsById: none, scoreBy: none, schoolYear: '2026-2027', name: (l) => `${l.lastName} & <x>` }
  const t = termTable(args)
  const width = t.widths.length
  assert.equal(width, 2 + 8 + 6 + 5 + 3)
  for (const row of t.body) if (row.cells) assert.equal(row.cells.length, width)
  assert.equal(t.head[1].length, width - 5); assert.equal(t.head[2].length, width - 4)
  assert.deepEqual(t.body.filter((x) => x.band).map((x) => x.band), ['MALE', 'FEMALE'])
  assert.deepEqual(t.summary.average, [86, null, 86])
  const field = termTable({ ...args, rec: { ...r, split: [0, 0, 100], weights: [40, 60, 0] } })
  assert.equal(field.head[0].length, 2 + 2 + 3)
  assert.equal(colName(0), 'A'); assert.equal(colName(26), 'AA')
  const zip = openZip(ecrWorkbook([{ name: 'Term 1', title: 'CLASS RECORD', lines: ['x'], table: t }, { name: 'Final', title: 'F', lines: [], table: finalTable(args) }]))
  assert.ok(zip.has('xl/worksheets/sheet2.xml'))
  const xml = await zip.text('xl/worksheets/sheet1.xml')
  assert.ok(xml.includes('A &amp; &lt;x&gt;')); assert.ok(xml.includes('<v>84.1</v>'))
})

test('GMRC / Values: six components by domain', () => {
  let r = base('8', 'Values Education')
  assert.deepEqual(E.compsOf(r).map((c) => c.key), ['wwc', 'wwa', 'ptc', 'pta', 'ptb', 'ex'])
  for (const k of ['wwc', 'wwa', 'ptc', 'pta', 'ptb']) r = put(col(r, k, 0, 10), 'a', `${k}0`, k === 'ptb' ? 5 : 10)
  r = put(col(r, 'ex', 2, 10), 'a', 'ex2', 10)
  const row = E.computeRow(r, '1', 'a', none, none, '2026')
  assert.equal(row.initial, 85); assert.equal(row.parts.ptb.ws, 15)
  const t = termTable({ rec: r, term: '1', learners: [L('a')], testsById: none, scoreBy: none, schoolYear: '2026', name: (l) => l.lastName })
  assert.equal(t.body[1].cells.length, t.widths.length)
  // switching to the standard layout keeps the domain scores in storage
  const std = E.cleanRecord({ ...r, preset: 'core' }, { classId: 'c1', subject: 'Values Education', grade: '8' })
  assert.equal(std.terms['1'].cols.wwc[0].hps, 10); assert.equal(std.terms['1'].scores.a.ptb0, 5)
  const test1 = { ...emptyTest('c1', '2026'), id: 'q', title: 'Quiz', subject: 'Values Education', term: '1' }
  assert.equal(E.placeTests(base('8', 'Values Education'), '1', [test1]).rec.terms['1'].cols.wwc[0].testId, 'q')
})

test('a subject in parts: term grade is the average of the parts', () => {
  const part = (name, score) => {
    let r = E.cleanRecord(null, { classId: 'c1', subject: name, grade: '7', fallbackPreset: 'skills' })
    for (const k of ['ww', 'pt']) r = put(col(r, k, 0, 100), 'a', `${k}0`, score)
    return put(col(r, 'ex', 2, 100), 'a', 'ex2', score)
  }
  const group = { ...base('7', 'MAPEH'), parts: E.MAPEH_GROUP, termsUsed: ['1'] }
  const partRecs = [part('Music and Arts', 100), part('PE and Health', 70)]
  assert.deepEqual(partRecs[1].weights, [20, 60, 20])
  const g = E.groupRows(group, partRecs, [L('a'), L('b')], none, none, '2026')
  assert.equal(g[0].terms[0], 88); assert.equal(g[0].grade, 88); assert.equal(g[1].grade, null)
  for (const term of ['1', 'final']) { const t = groupTable({ rec: group, partRecs, term, learners: [L('a')], testsById: none, scoreBy: none, schoolYear: '2026', name: (l) => l.lastName }); assert.equal(t.body[1].cells.length, t.widths.length); assert.equal(t.head[0].length, t.widths.length) }
  assert.deepEqual(E.cleanParts([' A ', 'a', '', 'B']), ['A', 'B'])
})
