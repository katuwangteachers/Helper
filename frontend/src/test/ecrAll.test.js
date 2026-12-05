// The class record download of a standard subject is one workbook: TERM 1-3 and FINAL linked with formulas (template ECRALL).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as E from '../lib/ecr.js'
import { termTable, finalTable } from '../lib/ecrSheet.js'
import { fillAll, fillTerm, regionCell } from '../lib/ecrTemplate.js'
import { openZip } from '../lib/zip.js'
import { learnerName } from '../lib/classes.js'
import { readRecordFiles } from '../lib/ecrImport.js'

const tpl = (n) => new Uint8Array(readFileSync(new URL(`../templates/${n}.xlsx`, import.meta.url)))
const ab = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength)
const learners = [
  { id: 'a', sex: 'M', lastName: 'Cruz', firstName: 'Juan', middleName: 'Dela' },
  { id: 'b', sex: 'F', lastName: 'Reyes', firstName: 'Ana', middleName: '' },
]
const info = { region: 'IV-A', division: 'Rizal', schoolId: '1', school: 'Sta. Ines IHS', year: '2026-2027', grade: 'Grade 9', section: 'Lawaan', teacher: 'Ms. Reyes', subject: 'Mathematics' }
function record() {
  let rec = E.cleanRecord(undefined, { classId: 'c', subject: 'Mathematics', grade: '9' })
  const w = E.compsOf(rec)[0].key
  rec = E.setColumn(rec, '1', w, 0, { hps: 20 }).rec
  rec = E.setColumn(rec, '2', w, 0, { hps: 20 }).rec
  rec = E.setScore(rec, '1', 'a', `${w}0`, '15')
  rec = E.setScore(rec, '2', 'b', `${w}0`, '18')
  return rec
}
const args = (rec) => ({ rec, learners, testsById: new Map(), scoreBy: new Map(), schoolYear: '2026-2027', name: learnerName })
const make = (rec, as = rec) => fillAll(tpl('ECRALL'), {
  rec: as, tables: { 1: termTable({ ...args(rec), term: '1' }), 2: termTable({ ...args(rec), term: '2' }), 3: termTable({ ...args(rec), term: '3' }) },
  finalTable: finalTable({ ...args(rec), term: 'final' }), info, name: learnerName, testsById: new Map(), columnHps: E.columnHps,
})

test('one workbook holds the three terms and the final grades, linked by formulas', async () => {
  const rec = record()
  assert.equal(rec.termsUsed.length, 3)
  const bytes = await make(rec)
  const zip = openZip(bytes)
  const wb = await zip.text('xl/workbook.xml')
  for (const n of ['TERM 1', 'TERM 2', 'TERM 3', 'FINAL', 'Grade Lookup']) assert.ok(wb.includes(`name="${n}"`), n)
  assert.match(wb, /fullCalcOnLoad="1"/)
  // each term sheet carries its own term and the data of its own term
  const t1 = await zip.text('xl/worksheets/sheet1.xml'), t2 = await zip.text('xl/worksheets/sheet2.xml'), fin = await zip.text('xl/worksheets/sheet4.xml')
  assert.match(t1, /FIRST TERM/); assert.match(t2, /SECOND TERM/)
  assert.match(t1, /<c r="F18"[^>]*><v>15<\/v>/)
  assert.match(t2, /<c r="F69"[^>]*><v>18<\/v>/)
  // FINAL: names and term grades are links to the term sheets, and the final grade formula is kept
  assert.match(fin, /<c r="C14"[^>]*><f>[^<]*'TERM 1'!C18[^<]*<\/f>/)
  assert.match(fin, /<c r="G65"[^>]*><f>[^<]*'TERM 2'!AC69[^<]*<\/f>/)
  assert.match(fin, /<c r="I14"[^>]*><f>[^<]*COUNT/)
  assert.match(t1, /<c r="AC18"[^>]*><f>[^<]*Grade Lookup/) // the term grade is a formula too
  assert.match(t1, /Cruz, Juan D\./)
  assert.ok(!zip.has('xl/calcChain.xml'))
})

test('the term sheets of the workbook read back like the separate files', async () => {
  const r = await readRecordFiles([{ name: 'all.xlsx', buffer: ab(await make(record())) }])
  assert.deepEqual(r.sheets.map((s) => s.term), ['1', '2', '3'])
  assert.equal(r.sheets[0].learners.length, 2)
  assert.deepEqual(r.skipped, ['FINAL', 'Grade Lookup'])
})

test('a GMRC subject or a subject that skips a term keeps the separate files', async () => {
  const rec = record()
  assert.equal(await make(rec, { ...rec, termsUsed: ['1', '2'] }), null)
  assert.equal(await make(rec, { ...rec, preset: 'gmrc' }), null)
  assert.ok(await fillTerm(tpl('ECR'), { kind: 'ECR', rec, term: '1', table: termTable({ ...args(rec), term: '1' }), info, name: learnerName, testsById: new Map(), columnHps: E.columnHps }))
})

test('the region is written without the word Region or the name in brackets', async () => {
  assert.equal(regionCell('Region IV-A (CALABARZON)'), 'IV-A')
  assert.equal(regionCell('NCR'), 'NCR')
  assert.equal(regionCell(''), '')
  const rec = record()
  const bytes = await make(rec).then(() => fillAll(tpl('ECRALL'), {
    rec, tables: { 1: termTable({ ...args(rec), term: '1' }), 2: termTable({ ...args(rec), term: '2' }), 3: termTable({ ...args(rec), term: '3' }) },
    finalTable: finalTable({ ...args(rec), term: 'final' }), info: { ...info, region: 'Region IV-A (CALABARZON)' }, name: learnerName, testsById: new Map(), columnHps: E.columnHps }))
  const t1 = await openZip(bytes).text('xl/worksheets/sheet1.xml')
  assert.match(t1, /<c r="F5"[^>]*><is><t[^>]*>IV-A<\/t>/)
})
