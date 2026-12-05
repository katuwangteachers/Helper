// ecrprev S4: the attendance print sheet is wired to the page and drawn from the attendance table.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { attendanceTable, attendanceMeta } from '../lib/attendance.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('the Attendance page opens the print preview with AttendancePrint and the saved paper', () => {
  const src = rd('pages/AttendancePage.jsx')
  assert.match(src, /import AttendancePrint from '\.\.\/components\/AttendancePrint\.jsx'/)
  assert.match(src, /<PrintPreview title=\{tr\('Print preview'\)\} paper=\{paperOf\(paperId\)\}/)
  assert.match(src, /getMeta\('reportPaper', 'a4'\)/)
  assert.match(src, /<AttendancePrint school=\{school\} table=\{table\} meta=\{attendanceMeta\(/)
})

test('the table gives AttendancePrint everything it draws', () => {
  const learners = [{ id: 'a', sex: 'M', lastName: 'Cruz', firstName: 'Ben' }, { id: 'b', sex: 'F', lastName: 'Dela', firstName: 'Ana' }]
  const t = attendanceTable({ learners, marks: { a: { '2026-12-03': 'A' } }, off: { '2026-12-08': '' }, month: '2026-12', name: (l) => `${l.lastName}, ${l.firstName}` })
  assert.equal(t.days.length, 23)
  assert.equal(t.widths.length, 2 + 23 + 3)
  assert.equal(t.head[0].length, 2 + 23 + 3)
  assert.equal(t.head[0][2 + 5].off, true) // 8 Dec is the 6th school day
  assert.equal(t.absentPerDay[2].n[2], 1)
  assert.equal(t.body.find((r) => r.cells)?.cells.length, 28)
  const m = attendanceMeta({ classText: 'Grade 8 - Rizal', month: '2026-12', teacher: 'T', year: '2026-2027' })
  assert.equal(m.month, 'December 2026')
})
