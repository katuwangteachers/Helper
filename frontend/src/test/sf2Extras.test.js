// The SF2 summary lines that come from the status of the learners (1st Friday of June cut-off, DRP / T/O / T/I in the month).
import test from 'node:test'
import assert from 'node:assert/strict'
import { enrolCutoff, sf2Extras } from '../lib/attendanceSetup.js'

test('the enrolment cut-off is the 1st Friday of June of the first year of the school year', () => {
  assert.equal(enrolCutoff('2026-2027'), '2026-06-05')
  assert.equal(enrolCutoff('2025-2026'), '2025-06-06')
  assert.equal(enrolCutoff('nonsense'), '')
})

test('enrolment as of the cut-off leaves out learners who left on or before it and who came in after it', () => {
  const learners = [{ id: 'a', sex: 'M' }, { id: 'b', sex: 'M' }, { id: 'c', sex: 'F' }, { id: 'd', sex: 'F' }, { id: 'e', sex: '' }]
  const status = {
    b: { kind: 'out', date: '2026-06-05' }, // left on the cut-off: not counted
    c: { kind: 'in', date: '2026-06-20' }, // came in after it: not counted
    d: { kind: 'in', date: '2026-06-01' }, // came in before it: counted
  }
  const x = sf2Extras({ learners, status, month: '2026-12', year: '2026-2027' })
  assert.deepEqual(x.enrol, [1, 1, 3]) // a | d | a, d, e (no sex: total only)
})

test('DRP, T/O and T/I count only the learners whose date falls in the report month, by sex', () => {
  const learners = [{ id: 'a', sex: 'M' }, { id: 'b', sex: 'F' }, { id: 'c', sex: 'F' }, { id: 'd', sex: 'M' }]
  const status = { a: { kind: 'drop', date: '2026-12-02' }, b: { kind: 'out', date: '2026-12-10' }, c: { kind: 'in', date: '2026-11-30' }, d: { kind: 'drop', date: '2026-12-15' } }
  const x = sf2Extras({ learners, status, month: '2026-12', year: '2026-2027' })
  assert.deepEqual(x.drop, [2, 0, 2]); assert.deepEqual(x.out, [0, 1, 1]); assert.deepEqual(x.inn, [0, 0, 0])
})
