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

test('the SF2 sheet follows the official form: 25 day columns, totals per day, guidelines, codes, reasons and the summary', () => {
  const src = rd('components/AttendancePrint.jsx')
  for (const t of ['School Form 2 (SF2) Daily Attendance Report of Learners', 'Report for the Month of', "LEARNER'S NAME", 'Total for the Month', 'MALE | TOTAL PER DAY', 'FEMALE | TOTAL PER DAY', 'COMBINED TOTAL PER DAY', 'GUIDELINES:', '1. CODES FOR CHECKING ATTENDANCE', '2. REASONS/CAUSES OF DROP-OUTS', 'Summary for the Month', 'I certify that this is a true and correct report', 'Attested by:']) assert.ok(src.includes(t), t)
  assert.match(src, /const COLS = 25/)
  assert.match(src, /data-keep="prev"/) // the footer is one block that is never alone on a sheet
})

test('attendanceMeta carries the grade, the section and the month key for the SF2 header', () => {
  const m = attendanceMeta({ classText: 'Grade 8 - Rizal', month: '2026-12', teacher: 'T', year: '2026-2027', grade: 'Grade 8', section: 'Rizal' })
  assert.equal(m.grade, 'Grade 8'); assert.equal(m.section, 'Rizal'); assert.equal(m.monthKey, '2026-12')
})
