// attendance S8: Excel download and import of the attendance record, and the page wiring.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { attendanceTable } from '../lib/attendance.js'
import { attendanceXlsx, monthOf, parseAttendanceSheet, planAttendanceImport, readAttendanceFile } from '../lib/attendanceXlsx.js'
import { readXlsx } from '../lib/xlsx.js'
import { FIL } from '../lib/lang.js'
import { fillSf2 } from '../lib/sf2Template.js'
import { openZip } from '../lib/zip.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const L = (id, last, first, sex) => ({ id, classId: 'c1', lastName: last, firstName: first, middleName: '', sex })
const learners = [L('a', 'Batalla', 'Raven', 'M'), L('b', 'Cruz', 'Juan', 'M'), L('c', 'Dela Rosa', 'Ana', 'F')]
const name = (l) => `${l.lastName}, ${l.firstName}`
const MONTH = '2026-12'
const meta = { classText: 'Grade 8 - Kamagong', month: MONTH, teacher: 'T. Reyes', year: '2026-2027', schoolName: 'Sta. Ines', schoolHead: 'H. Cruz' }
const build = (marks, off) => attendanceTable({ learners, marks, off, month: MONTH, name })

async function roundTrip(marks, off) {
  const bytes = attendanceXlsx({ table: build(marks, off), meta })
  const file = await readAttendanceFile({ name: 'x.xlsx', buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) })
  return file.sheets[0]
}

test('month words are read', () => {
  assert.equal(monthOf('December 2026'), '2026-12')
  assert.equal(monthOf('x', 'Month: Jan 2027'), '2027-01')
  assert.equal(monthOf('Sheet1'), '')
})

test('the download reads back: month, class, learners, marks and the no-class day', async () => {
  const sheet = await roundTrip({ a: { '2026-12-03': 'A', '2026-12-04': 'L' }, c: { '2026-12-07': 'A' } }, { '2026-12-08': '' })
  assert.equal(sheet.month, MONTH)
  assert.equal(sheet.classText, 'Grade 8 - Kamagong')
  assert.equal(sheet.days.length, 23)
  assert.deepEqual(sheet.learners.map((l) => l.name), ['Batalla, Raven', 'Cruz, Juan', 'Dela Rosa, Ana'])
  assert.deepEqual(sheet.learners[0].marks, { 3: 'A', 4: 'L' })
  assert.deepEqual(sheet.learners[2].marks, { 7: 'A' })
  assert.deepEqual(sheet.offDays, [8])
})

test('importing the same file changes nothing; a changed file lists exactly the differences', async () => {
  const marks = { a: { '2026-12-03': 'A' }, b: { '2026-12-04': 'L' } }
  const sheet = await roundTrip(marks, { '2026-12-08': '' })
  const same = planAttendanceImport({ sheet, month: MONTH, learners, current: { marks, off: { '2026-12-08': '' } } })
  assert.equal(same.changes, 0)
  assert.equal(same.matched, 3)
  // saved state is empty: 2 marks and 1 no-class day come in
  const fresh = planAttendanceImport({ sheet, month: MONTH, learners, current: { marks: {}, off: {} } })
  assert.equal(fresh.offs.length, 1)
  assert.deepEqual(fresh.offs[0], { day: '2026-12-08', off: true })
  assert.deepEqual(fresh.marks.map((m) => `${m.learnerId} ${m.day} ${m.mark}`).sort(), ['a 2026-12-03 A', 'b 2026-12-04 L'])
  assert.deepEqual([fresh.stat.absent, fresh.stat.late, fresh.stat.add], [1, 1, 2])
  // saved state has an extra mark and a wrong no-class day: they are removed
  const stale = planAttendanceImport({ sheet, month: MONTH, learners, current: { marks: { ...marks, c: { '2026-12-09': 'A' } }, off: { '2026-12-10': '' } } })
  assert.ok(stale.marks.some((m) => m.learnerId === 'c' && m.day === '2026-12-09' && m.mark === ''))
  assert.equal(stale.stat.clear, 1)
  assert.deepEqual(stale.offs.map((o) => `${o.day} ${o.off}`).sort(), ['2026-12-08 true', '2026-12-10 false'])
})

test('learners not in the class are listed and skipped; days outside the school year and locked days are left alone', async () => {
  const sheet = await roundTrip({ a: { '2026-12-03': 'A', '2026-12-04': 'A' } }, {})
  const some = planAttendanceImport({ sheet, month: MONTH, learners: learners.slice(1), current: { marks: {}, off: {} } })
  assert.deepEqual(some.unmatched, ['Batalla, Raven'])
  assert.equal(some.marks.length, 0)
  const gated = planAttendanceImport({ sheet, month: MONTH, learners, current: { marks: {}, off: {} }, outside: { '2026-12-03': '' }, lock: (id, day) => id === 'a' && day === '2026-12-04' })
  assert.equal(gated.marks.length, 0)
  assert.equal(gated.skipped, 1)
})

test('a file that is not an attendance grid is refused with a message that has a Filipino line', async () => {
  assert.equal(parseAttendanceSheet('Sheet1', [['a', 'b'], ['1', '2']]), null)
  await assert.rejects(readAttendanceFile({ name: 'x.xlsx', buffer: new Uint8Array([1, 2, 3]).buffer }), (e) => FIL[e.message] !== undefined)
})

test('the written file is a normal workbook: summary lines and signatures are in it', async () => {
  const bytes = attendanceXlsx({ table: build({}, {}), meta })
  const book = await readXlsx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const all = book[0].rows.flat()
  assert.ok(all.includes('Registered learners') && all.includes('H. Cruz (School head)') && all.includes('Summary'))
})

test('the page has Import and Download beside Preview, no "Saved" chip, and every new text has a Filipino line', () => {
  const page = rd('pages/AttendancePage.jsx')
  assert.ok(!page.includes('Saved on this device') && !/setNote/.test(page))
  assert.match(page, /tr\('Import'\)[\s\S]*tr\('Download'\)[\s\S]*tr\('Preview'\)/)
  assert.ok(!/class="rec-tabs att-sub"|rec-tabs att-sub/.test(page))
  for (const f of ['pages/AttendancePage.jsx', 'components/AttendanceImportDialog.jsx']) {
    const texts = new Set()
    for (const m of rd(f).matchAll(/\b(?:tr|fmt)\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) texts.add(m[2].replace(/\\'/g, "'"))
    assert.deepEqual([...texts].filter((t) => FIL[t] === undefined && !/^\{c\} · \{m\}$/.test(t)), [], f)
  }
  assert.ok(FIL['That month is not in this school year.'])
})

test('the name column is highlighted like the class record', () => {
  const css = rd('depth.css')
  assert.match(css, /\.table-wrap \.att-table tbody tr:hover td\.att-name \{ background: var\(--row-hover\); \}/)
  assert.match(css, /\.att-table th\.att-name, \.table-wrap \.att-table td\.att-name \{ box-shadow: var\(--cast-x\)/)
})

// ---- the DepEd SF2 template (src/templates/SF2.xlsx) ----
const TEMPLATE = () => new Uint8Array(readFileSync(new URL('../templates/SF2.xlsx', import.meta.url)))
const buf = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
const status = { b: { kind: 'out', date: '2026-12-10', reason: 'moved' } }
const lock = (id, day) => id === 'b' && day >= '2026-12-10'
const sf2Meta = { month: MONTH, year: '2026-2027', schoolId: '301234', schoolName: 'Sta. Ines IHS', grade: '8', section: 'Kamagong', teacher: 'Lucky Reyes', schoolHead: 'J. Rivera' }
const sf2Table = (marks = { a: { '2026-12-03': 'A', '2026-12-04': 'L' }, c: { '2026-12-07': 'A' } }) =>
  attendanceTable({ learners, marks, off: { '2026-12-08': '' }, month: MONTH, name, lock, remarks: (l) => (status[l.id] ? 'T/O December 10: moved' : '') })

test('the SF2 template is filled: heading, names by sex, marks, per-day totals, summary', async () => {
  const bytes = await fillSf2(TEMPLATE(), { table: sf2Table(), learners, status, meta: sf2Meta })
  const z = openZip(bytes)
  const xml = await z.text('xl/worksheets/sheet1.xml')
  assert.ok(z.has('xl/media/image1.png') || [...z.names].some((n) => n.startsWith('xl/media/')), 'seal and logo kept')
  assert.ok(!z.has('xl/calcChain.xml'))
  for (const t of ['301234', 'DECEMBER 2026', 'Sta. Ines IHS', 'Kamagong', 'LUCKY REYES', 'J. RIVERA', 'Batalla, Raven', 'Dela Rosa, Ana', 'T/O December 10: moved']) assert.ok(xml.includes(t), t)
  assert.match(xml, /<c r="C13"[^>]*><is><t[^>]*>Batalla, Raven/)
  assert.match(xml, /<c r="C64"[^>]*><is><t[^>]*>Dela Rosa, Ana/) // the first female seat
  assert.match(xml, /<c r="G13"[^>]*><is><t[^>]*>✗/) // Dec 3 is the 3rd school day (G)
  assert.match(xml, /<c r="H13"[^>]*><is><t[^>]*>\//) // Dec 4, tardy
  assert.match(xml, /<c r="J13"[^>]*><is><t[^>]*>—/) // Dec 8 (J, the 6th school day), no class
  assert.match(xml, /<c r="AE13"[^>]*><f>[^<]*<\/f><v>0\.5<\/v>/) // tardy counts half
  assert.match(xml, /<c r="G63"[^>]*><f>COUNTIF\(G13:G62,&quot;✗&quot;\)<\/f><v>1<\/v>/) // one boy absent on Dec 3
  assert.match(xml, /<c r="I114"[^>]*><f>COUNTIF\(I64:I113,&quot;✗&quot;\)<\/f><v>1<\/v>/) // one girl absent on Dec 7
  assert.match(xml, /No\. of Days of Classes: 22/)
  // the 23 school days of December fill E:AA; the template's sample columns after them are cleared
  assert.match(xml, /<c r="AA11"[^>]*><v>31<\/v>/)
  assert.ok(!/<c r="AB11"[^>]*><v>/.test(xml))
})

test('the filled SF2 reads back through Import: same marks, same no-class day, nothing to change', async () => {
  const marks = { a: { '2026-12-03': 'A', '2026-12-04': 'L' }, c: { '2026-12-07': 'A' } }
  const bytes = await fillSf2(TEMPLATE(), { table: sf2Table(marks), learners, status, meta: sf2Meta })
  const file = await readAttendanceFile({ name: 'sf2.xlsx', buffer: buf(bytes) })
  const sheet = file.sheets[0]
  assert.equal(sheet.month, MONTH)
  assert.deepEqual(sheet.learners.map((l) => l.name), ['Batalla, Raven', 'Cruz, Juan', 'Dela Rosa, Ana'])
  assert.deepEqual(sheet.learners[0].marks, { 3: 'A', 4: 'L' })
  assert.deepEqual(sheet.offDays, [8])
  const plan = planAttendanceImport({ sheet, month: MONTH, learners, current: { marks, off: { '2026-12-08': '' } }, lock })
  assert.equal(plan.changes, 0)
})

test('the SF2 is not used when the learners do not fit: no sex set, or more than 50 of one sex', async () => {
  const odd = [...learners, { id: 'x', classId: 'c1', lastName: 'Zed', firstName: 'Zed', middleName: '', sex: '' }]
  const t1 = attendanceTable({ learners: odd, marks: {}, off: {}, month: MONTH, name })
  assert.equal(await fillSf2(TEMPLATE(), { table: t1, learners: odd, meta: sf2Meta }), null)
  const many = Array.from({ length: 51 }, (_, i) => L(`m${i}`, `Last${String(i).padStart(2, '0')}`, 'A', 'M'))
  const t2 = attendanceTable({ learners: many, marks: {}, off: {}, month: MONTH, name })
  assert.equal(await fillSf2(TEMPLATE(), { table: t2, learners: many, meta: sf2Meta }), null)
})

test('the page tries the SF2 template first and falls back to the plain file', () => {
  const page = rd('pages/AttendancePage.jsx')
  assert.match(page, /import\('\.\.\/lib\/sf2Template\.js'\)[\s\S]*loadTemplate\('SF2'\)[\s\S]*attendanceXlsx\(/)
  assert.match(rd('lib/ecrTemplateFiles.js'), /SF2 from '\.\.\/templates\/SF2\.xlsx\?url'/)
})
