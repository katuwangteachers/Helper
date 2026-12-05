import test from 'node:test'
import assert from 'node:assert/strict'
import { resultRows, classResultCsv, missedItems, missedText, REMARKS } from '../lib/results.js'
import { emptyTest } from '../lib/tests.js'

const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'
t.parts = [{ id: 'p', type: 'mc', count: 10, points: 1, choices: 4, tagStyle: 'letters' }]
const L = (id, last, sex) => ({ id, classId: 'c1', lastName: last, firstName: 'X', middleName: '', lrn: '1', sex })
const learners = [L('g1', 'Abad', 'F'), L('b2', 'Zulueta', 'M'), L('b1', 'Cruz', 'M'), L('b3', 'Dela', 'M'), L('b4', 'Eva', 'M')]
const recs = [
  { id: 'a', testId: 't1', learnerId: 'b1', score: 9, total: 10, answers: { 1: { a: 'A', st: 'ok', ok: true }, 2: { a: 'B', st: 'ok', ok: false }, 3: { a: '', st: 'blank', ok: false } } },
  { id: 'b', testId: 't1', learnerId: 'g1', score: 5, total: 10, manual: true, answers: {} },
  { id: 'c', testId: 't1', learnerId: 'b2', score: null, total: 0, absent: 'absent' },
  { id: 'd', testId: 't1', learnerId: 'b3', score: null, total: 10 },
]
test('rows: boys first, remarks, levels, summary leaves out absent and no score', () => {
  const r = resultRows({ test: t, learners, records: recs, pass: 75 })
  assert.deepEqual(r.rows.map((x) => x.learner.id), ['b1', 'b3', 'b4', 'b2', 'g1'])
  const cruz = r.rows[0]; assert.equal(cruz.pct, 90); assert.equal(cruz.remark, REMARKS.pass); assert.equal(cruz.level, 'Closely approximating mastery')
  assert.equal(r.rows.find((x) => x.learner.id === 'g1').remark, REMARKS.below)
  assert.equal(r.rows.find((x) => x.learner.id === 'b2').remark, REMARKS.absent)
  assert.equal(r.rows.find((x) => x.learner.id === 'b3').remark, REMARKS.none)
  assert.equal(r.rows.find((x) => x.learner.id === 'b4').remark, REMARKS.none)
  assert.equal(r.summary.n, 2); assert.equal(r.summary.mps, 70); assert.equal(r.summary.passRate, 50)
  assert.deepEqual(r.counts, { absent: 1, excused: 0, none: 2 })
})
test('items missed come from checked papers only', () => {
  assert.deepEqual(missedItems(recs[0]), [2, 3]); assert.deepEqual(missedItems(recs[1]), []); assert.deepEqual(missedItems(null), [])
  const r = resultRows({ test: t, learners, records: recs })
  assert.equal(missedText(r.rows[0]), '2, 3'); assert.equal(missedText(r.rows.find((x) => x.learner.id === 'g1')), '')
  assert.match(missedText({ kind: 'score', missed: [] }), /None/)
})
test('class result CSV has the table, MPS and passing rate', () => {
  const csv = classResultCsv(resultRows({ test: t, learners, records: recs }))
  assert.ok(csv.startsWith('\uFEFF"Learner","LRN"')); assert.match(csv, /"MPS %"/); assert.match(csv, /"Below passing"/); assert.match(csv, /"No score yet"/)
})
