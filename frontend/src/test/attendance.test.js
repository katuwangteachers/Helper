import { test } from 'node:test'
import assert from 'node:assert/strict'
import { schoolYearMonths, monthDays, schoolDays, longestAbsentRun, attendanceSummary, attendanceTable, defaultMonth, monthLabel, nextMark } from '../lib/attendance.js'

const kid = (id, sex) => ({ id, sex, lastName: id, firstName: 'X' })
const name = (l) => l.lastName

test('the school year runs June to March', () => {
  assert.deepEqual(schoolYearMonths('2026-2027'), ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'])
  assert.deepEqual(schoolYearMonths('2026-2028'), [])
  assert.deepEqual(schoolYearMonths(''), [])
})

test('month days are Monday to Friday, in weeks of five', () => {
  const d = monthDays('2026-12') // 1 December 2026 is a Tuesday
  assert.equal(d.length, 23)
  assert.deepEqual(d.slice(0, 3).map((x) => [x.d, x.wd, x.week]), [[1, 'T', 0], [2, 'W', 0], [3, 'TH', 0]])
  assert.equal(d[4].wd, 'M'); assert.equal(d[4].week, 1)
  assert.equal(d.at(-1).day, '2026-12-31')
  assert.equal(monthDays('2026-13').length, 0)
})

test('a month that starts on a Saturday starts its first week on the next Monday', () => {
  const d = monthDays('2026-08') // 1 August 2026 is a Saturday
  assert.deepEqual([d[0].d, d[0].wd, d[0].week], [3, 'M', 0])
})

test('no-class days leave the school days', () => {
  assert.equal(schoolDays('2026-12', { '2026-12-24': 'Break', '2026-12-25': 'Christmas' }).length, 21)
})

test('a run of absences is not broken by a no-class day', () => {
  const days = schoolDays('2026-12', { '2026-12-03': 'x' })
  const marks = { '2026-12-01': 'A', '2026-12-02': 'A', '2026-12-03': 'A', '2026-12-04': 'A', '2026-12-07': 'A', '2026-12-08': 'L' }
  assert.equal(longestAbsentRun(days, marks), 4) // the 3rd is not a school day, so it does not count
  assert.equal(longestAbsentRun(days, { ...marks, '2026-12-08': 'A', '2026-12-09': 'A' }), 6)
})

test('summary: counts, average daily attendance and percentage by sex', () => {
  const learners = [kid('a', 'M'), kid('b', 'M'), kid('c', 'F'), kid('d', '')]
  const off = { '2026-12-24': '', '2026-12-25': '' } // 21 school days
  const marks = { a: { '2026-12-01': 'A', '2026-12-02': 'A', '2026-12-03': 'L', '2026-12-24': 'A' }, c: { '2026-12-01': 'A' } }
  const s = attendanceSummary({ learners, marks, off, month: '2026-12' })
  assert.equal(s.schoolDays, 21)
  assert.deepEqual(s.enrolled, [2, 1, 4])
  assert.deepEqual(s.absent, [2, 1, 3]) // the absence on the 24th is a no-class day: not counted
  assert.deepEqual(s.late, [1, 0, 1])
  assert.deepEqual(s.ada, [1.9, 0.95, 3.86])
  assert.deepEqual(s.pct, [95.24, 95.24, 96.43])
  assert.deepEqual(s.five, [0, 0, 0])
})

test('summary of an empty class is all zeros, not NaN', () => {
  const s = attendanceSummary({ learners: [], month: '2026-12' })
  assert.deepEqual([s.enrolled, s.ada, s.pct], [[0, 0, 0], [0, 0, 0], [0, 0, 0]])
})

test('the table has the class record shape: bands, numbering per sex, counts, no marks on no-class days', () => {
  const learners = [kid('c', 'F'), kid('b', 'M'), kid('a', 'M')]
  const t = attendanceTable({ learners, marks: { a: { '2026-12-01': 'A', '2026-12-03': 'L' }, b: { '2026-12-24': 'A' } }, off: { '2026-12-24': 'Break' }, month: '2026-12', name })
  assert.equal(t.head.length, 2)
  assert.equal(t.head[0].length, 2 + 23 + 3)
  assert.equal(t.head[1].length, 23)
  assert.deepEqual(t.body.map((r) => r.band || r.cells[1]), ['MALE', 'a', 'b', 'FEMALE', 'c'])
  const a = t.body[1].cells
  assert.equal(a.length, t.widths.length)
  assert.deepEqual([a[0], a[2], a[4]], [1, 'A', 'L'])
  assert.deepEqual(a.slice(-3), [1, 1, ''])
  const b = t.body[2].cells
  assert.equal(b[2 + t.days.findIndex((x) => x.day === '2026-12-24')], '')
  assert.deepEqual(b.slice(-3), ['', '', ''])
})

test('a tap goes present, absent, late, present', () => {
  assert.deepEqual(['', 'A', 'L'].map(nextMark), ['A', 'L', ''])
  assert.equal(nextMark(undefined), 'A')
})

test('default month and month label', () => {
  assert.equal(defaultMonth('2026-2027', new Date(2026, 11, 4)), '2026-12')
  assert.equal(defaultMonth('2026-2027', new Date(2026, 4, 4)), '2026-06')
  assert.equal(monthLabel('2026-12'), 'December 2026')
})
