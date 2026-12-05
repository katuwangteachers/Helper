import test from 'node:test'
import assert from 'node:assert/strict'
import { cellOf, scoreError, manualRecord, recordTable, recordCsv, cellText } from '../lib/record.js'
import { emptyTest } from '../lib/tests.js'

const mk = (id) => {
  const t = emptyTest({ classId: 'c1', schoolYear: '2026-2027' })
  t.id = id; t.parts = [{ id: 'p1', type: 'mc', count: 10, points: 2, choices: 4, tagStyle: 'letters' }]
  return t
}
const L = (id, last) => ({ id, classId: 'c1', lastName: last, firstName: 'X', middleName: '', lrn: '1', sex: 'M' })

test('typed scores are checked: numbers only, within the total', () => {
  assert.equal(scoreError('', 20), 'Type the score.')
  assert.ok(scoreError('abc', 20)); assert.ok(scoreError('21', 20)); assert.ok(scoreError('5', 0))
  assert.equal(scoreError('37,5', 40), ''); assert.equal(scoreError('20', 20), '')
})
test('manual, absent and excused records', () => {
  const t = mk('t1'), l = L('l1', 'Cruz')
  const m = manualRecord({ test: t, learner: l, kind: 'score', score: '17,5' })
  assert.equal(m.id, 'sc_t1_l1'); assert.equal(m.score, 17.5); assert.equal(m.total, 20); assert.equal(m.manual, true)
  assert.deepEqual(cellOf(m, t), { kind: 'manual', score: 17.5, total: 20, pct: 87.5 })
  const a = manualRecord({ test: t, learner: l, kind: 'absent' })
  assert.equal(a.score, null); assert.equal(cellOf(a, t).kind, 'absent')
  assert.equal(cellOf(manualRecord({ test: t, learner: l, kind: 'excused' }), t).kind, 'excused')
})
test('checked papers, no key, nothing', () => {
  const t = mk('t1')
  assert.equal(cellOf(null, t).kind, 'none'); assert.equal(cellOf(null, t).pct, null)
  assert.equal(cellOf({ score: null, total: 20 }, t).kind, 'nokey')
  assert.deepEqual(cellOf({ score: 15, total: 20 }, t), { kind: 'score', score: 15, total: 20, pct: 75 })
})
test('table: averages leave out absent and empty cells; class mean per test', () => {
  const t1 = mk('t1'), t2 = mk('t2'), a = L('a', 'A'), b = L('b', 'B')
  const scores = [{ testId: 't1', learnerId: 'a', score: 20, total: 20 }, { testId: 't2', learnerId: 'a', score: 10, total: 20 }, { testId: 't1', learnerId: 'b', score: null, absent: 'absent' }]
  const tb = recordTable({ learners: [a, b], tests: [t1, t2], scores })
  assert.equal(tb.rows[0].avg, 75); assert.equal(tb.rows[1].avg, null)
  assert.deepEqual(tb.stats, [{ count: 1, mean: 100 }, { count: 1, mean: 50 }])
  const csv = recordCsv({ table: tb, tests: [t1, t2], name: (l) => l.lastName, testLabel: (t) => t.id })
  assert.ok(csv.includes('"A","1","20/20","10/20","75"')); assert.ok(csv.includes('"B","1","A","",""')); assert.equal(cellText({ kind: 'excused' }), 'Exc.')
})
