// attset S1: attendance settings (school year start / end, Term 2) and learner status (transferred out / in, dropped out).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FIL } from '../lib/lang.js'
import { attendanceTable, attendanceSummary } from '../lib/attendance.js'
import { cleanSetup, cleanStatusMap, dateOf, defaultSetup, lockOf, outsideDays, setupError, statusText } from '../lib/attendanceSetup.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const kid = (id, sex) => ({ id, sex, lastName: id, firstName: 'X' })
const name = (l) => l.lastName

test('the settings default to June 1 - March 31 and are cleaned', () => {
  assert.deepEqual(defaultSetup('2026-2027'), { start: '2026-06-01', end: '2027-03-31', term2: '' })
  assert.deepEqual(cleanSetup({ start: '2026-06-08', end: 'x', term2: '2026-11-02' }, '2026-2027'), { start: '2026-06-08', end: '2027-03-31', term2: '2026-11-02' })
  assert.equal(cleanSetup({ term2: '2027-02-30' }, '2026-2027').term2, '') // no such day
  assert.equal(dateOf('2027-02', 29), '') // 2027 is not a leap year
})

test('the settings are checked', () => {
  const ok = { start: '2026-06-08', end: '2027-03-31', term2: '2026-11-02' }
  assert.equal(setupError(ok), '')
  assert.ok(setupError({ ...ok, end: '2026-06-01' }))
  assert.ok(setupError({ ...ok, term2: '2026-06-08' }))
  assert.ok(setupError({ ...ok, start: '' }))
})

test('days before the first and after the last day of classes are outside the school year', () => {
  const out = outsideDays('2026-06', { start: '2026-06-08', end: '2027-03-31' })
  assert.deepEqual(Object.keys(out), ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05'])
  assert.deepEqual(outsideDays('2026-12', defaultSetup('2026-2027')), {})
})

test('a learner who left stops counting from the date; one who came in starts on it', () => {
  const lock = lockOf(cleanStatusMap({ a: { kind: 'out', date: '2026-12-10', reason: 'moved' }, b: { kind: 'in', date: '2026-12-10' }, c: { kind: 'bad', date: '2026-12-10' }, d: { kind: 'drop', date: 'x' } }))
  assert.equal(lock('a', '2026-12-09'), false); assert.equal(lock('a', '2026-12-10'), true)
  assert.equal(lock('b', '2026-12-09'), true); assert.equal(lock('b', '2026-12-10'), false)
  assert.equal(lock('c', '2026-12-31'), false); assert.equal(lock('d', '2026-12-31'), false); assert.equal(lock('zz', '2026-12-31'), false)
})

test('the Remarks column says what happened', () => {
  assert.equal(statusText({ kind: 'out', date: '2026-12-10', reason: 'moved to Manila' }), 'T/O December 10: moved to Manila')
  assert.equal(statusText({ kind: 'drop', date: '2026-11-03', reason: '' }), 'Dropped November 3')
  assert.equal(statusText(undefined), '')
})

test('the table and the summary leave out the days a learner does not count', () => {
  const learners = [kid('a', 'M'), kid('b', 'F')]
  const marks = { a: { '2026-12-02': 'A', '2026-12-15': 'A' } }
  const status = { a: { kind: 'out', date: '2026-12-10', reason: 'moved' } }
  const lock = lockOf(status)
  const t = attendanceTable({ learners, marks, month: '2026-12', name, lock, remarks: (l) => statusText(status[l.id]) })
  const row = t.body.find((r) => r.id === 'a').cells
  assert.equal(row[2 + 1], 'A') // 2 Dec
  assert.equal(row[2 + 10], '') // 15 Dec is after he left: the mark is not shown
  assert.equal(row[2 + 23], 1) // Absent counts only 2 Dec
  assert.equal(row.at(-1), 'T/O December 10: moved')
  const s = attendanceSummary({ learners, marks, month: '2026-12', lock })
  assert.deepEqual(s.enrolled, [0, 1, 1]) // at the end of the month only b is registered
  assert.deepEqual(s.absent, [1, 0, 1])
  // 23 days: a counts 7 school days (1-9 Dec: 1,2,3,4,7,8,9), b counts 23
  assert.equal(s.ada[2], Math.round(((7 + 23 - 1) / 23) * 100) / 100)
  assert.equal(t.absentPerDay[10].n[2], 0) // 15 Dec
})

test('with no lock the summary is what it was', () => {
  const learners = [kid('a', 'M'), kid('b', 'F')]
  const s = attendanceSummary({ learners, marks: { a: { '2026-12-02': 'A' } }, month: '2026-12' })
  assert.deepEqual(s.enrolled, [1, 1, 2]); assert.deepEqual(s.absent, [1, 0, 1]); assert.equal(s.ada[2], Math.round(((23 * 2 - 1) / 23) * 100) / 100)
})

test('the page has the gear, clickable names and saves settings and status one at a time', () => {
  const src = rd('pages/AttendancePage.jsx')
  assert.match(src, /<IconBtn icon="gear" className="rec-gear"/)
  assert.match(src, /className="att-who"/)
  assert.match(src, /<AttendanceSetupDialog/); assert.match(src, /<LearnerStatusDialog/)
  assert.match(src, /saveStatus\(status, dialog\.learner\.id, v\)/)
  assert.match(rd('db/db.js'), /PREF_KEYS = new Set\([^)]*'attSetup', 'attStatus'/)
})

test('every text of the new dialogs has a Filipino line', () => {
  const src = rd('components/AttendanceSetupDialogs.jsx') + rd('lib/attendanceSetup.js')
  const texts = new Set()
  for (const m of src.matchAll(/\btr\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) texts.add(m[2])
  for (const m of src.matchAll(/(?:return|=) '((?:Choose|The school|Term 2 must)[^']+)'/g)) texts.add(m[1])
  for (const m of src.matchAll(/'((?:Transferred|Dropped) (?:Out|In))'/g)) texts.add(m[1])
  for (const m of src.matchAll(/tr\(kind === 'in' \? '([^']+)' : '([^']+)'\)/g)) { texts.add(m[1]); texts.add(m[2]) }
  assert.ok(texts.size > 12)
  assert.deepEqual([...texts].filter((t) => FIL[t] === undefined), [])
  for (const m of ['January', 'June', 'December']) assert.ok(FIL[m])
})
