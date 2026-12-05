import test from 'node:test'
import assert from 'node:assert/strict'
import { DEPED_ROWS, transmute, gradeFn, rowProblems, sortRows, cleanGradeSettings, defaultGradeSettings } from '../lib/transmute.js'
import { resultRows, classResultCsv } from '../lib/results.js'
import { emptyTest } from '../lib/tests.js'

test('DepEd table: edges of the bands', () => {
  const s = { mode: 'deped' }
  const cases = [[100, 100], [99.5, 100], [99.49, 99], [70, 75], [69.99, 74], [65.34, 74], [65.33, 73], [4.68, 61], [4.67, 60], [0, 60], [75, 79], [76, 80], [85, 87], [96, 97]]
  for (const [p, g] of cases) assert.equal(transmute(p, s), g, `${p}`)
})
test('DepEd table has 41 rows, falling grades, and 75 is the passing grade at 70%', () => {
  assert.equal(DEPED_ROWS.length, 41)
  for (let i = 1; i < DEPED_ROWS.length; i++) { assert.ok(DEPED_ROWS[i][0] < DEPED_ROWS[i - 1][0]); assert.ok(DEPED_ROWS[i][1] < DEPED_ROWS[i - 1][1]) }
  assert.deepEqual(DEPED_ROWS.at(-1), [0, 60])
})
test('off, empty and out-of-range inputs', () => {
  assert.equal(transmute(80, { mode: 'off' }), null)
  assert.equal(gradeFn({ mode: 'off' }), null)
  assert.equal(transmute(null, { mode: 'deped' }), null)
  assert.equal(transmute('', { mode: 'deped' }), null)
  assert.equal(transmute(120, { mode: 'deped' }), 100)
  assert.equal(transmute(-5, { mode: 'deped' }), 60)
})
test('custom table: sorted any way, text numbers with comma, plain grading', () => {
  const rows = [['0', '50'], ['50', '75'], ['75,5', '90'], ['90', '100']]
  assert.deepEqual(rowProblems(rows), [])
  const s = { mode: 'custom', rows }
  assert.equal(transmute(49.9, s), 50); assert.equal(transmute(50, s), 75); assert.equal(transmute(75.5, s), 90); assert.equal(transmute(95, s), 100)
  assert.deepEqual(sortRows(rows)[0], [90, 100])
})
test('custom table problems are plain words', () => {
  assert.match(rowProblems([])[0], /at least one/)
  assert.match(rowProblems([['10', '75']])[0], /start at 0/)
  assert.match(rowProblems([['0', '60'], ['0', '70']])[0], /same percent/)
  assert.match(rowProblems([['0', 'x']])[0], /grade/)
  assert.match(rowProblems([['101', '70'], ['0', '60']])[0], /From %/)
})
test('bad saved settings fall back to the DepEd table', () => {
  assert.equal(cleanGradeSettings(null).mode, 'deped')
  assert.equal(cleanGradeSettings({ mode: 'custom', rows: [['5', '70']] }).rows.length, 41)
  assert.equal(cleanGradeSettings({ mode: 'zzz' }).mode, 'deped')
  assert.equal(cleanGradeSettings({ mode: 'off' }).mode, 'off')
  assert.equal(defaultGradeSettings().rows.length, 41)
})
test('results: grade per learner, MPS grade, CSV column only when grades are on', () => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'
  t.parts = [{ id: 'p', type: 'mc', count: 10, points: 1, choices: 4, tagStyle: 'letters' }]
  const learners = [{ id: 'a', classId: 'c1', lastName: 'Abad', firstName: 'X', middleName: '', lrn: '1', sex: 'M' }, { id: 'b', classId: 'c1', lastName: 'Bayani', firstName: 'Y', middleName: '', lrn: '2', sex: 'M' }]
  const records = [{ id: '1', testId: 't1', learnerId: 'a', score: 6, total: 10, manual: true, answers: {} }]
  const on = resultRows({ test: t, learners, records, grade: gradeFn({ mode: 'deped' }) })
  assert.equal(on.rows[0].grade, 72); assert.equal(on.rows[1].grade, null); assert.equal(on.mpsGrade, 72); assert.equal(on.hasGrade, true)
  assert.match(classResultCsv(on).split('\r\n')[0], /"Percent","Grade","Level"/)
  const off = resultRows({ test: t, learners, records })
  assert.equal(off.hasGrade, false); assert.equal(off.rows[0].grade, null)
  assert.ok(!classResultCsv(off).includes('"Grade"'))
})
test('DepEd mode is zero-based from SY 2027-2028; own tables are not changed', () => {
  assert.equal(transmute(81.5, { mode: 'deped' }, '2027-2028'), 82)
  assert.equal(transmute(12, { mode: 'deped' }, '2027-2028'), 60)
  assert.equal(transmute(70, { mode: 'deped' }, '2026-2027'), 75)
  assert.equal(transmute(70, { mode: 'custom', rows: [[0, 50]] }, '2027-2028'), 50)
})
