// s32: the class record Excel files are the set DepEd templates, filled in.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as E from '../lib/ecr.js'
import { termTable, finalTable, groupTable } from '../lib/ecrSheet.js'
import { templateFor, fillTerm, fillFinal, patchSheet } from '../lib/ecrTemplate.js'
import { openZip } from '../lib/zip.js'
import { learnerName } from '../lib/classes.js'

const tpl = (n) => new Uint8Array(readFileSync(new URL(`../templates/${n}.xlsx`, import.meta.url)))
const learners = [
  { id: 'a', sex: 'M', lastName: 'Cruz', firstName: 'Juan', middleName: 'Dela' },
  { id: 'b', sex: 'F', lastName: 'Reyes', firstName: 'Ana', middleName: '' },
]
const info = { region: 'IV-A', division: 'Cavite', schoolId: '1', school: 'Sta. Ines IHS', year: '2026-2027', grade: 'Grade 9', section: 'Lawaan', teacher: 'Ms. Reyes', subject: 'Math' }

function sample(grade, subject) {
  let rec = E.cleanRecord(undefined, { classId: 'c', subject, grade })
  const first = E.compsOf(rec)[0].key
  rec = E.setColumn(rec, '1', first, 0, { hps: 20 }).rec
  rec = E.setScore(rec, '1', 'a', `${first}0`, '15')
  return rec
}
const args = (rec) => ({ rec, learners, testsById: new Map(), scoreBy: new Map(), schoolYear: '2026-2027', name: learnerName })

test('the template follows the subject and grade level', () => {
  assert.deepEqual(templateFor(sample('9', 'Mathematics'), '9'), { term: 'ECR', final: 'FINAL' })
  assert.deepEqual(templateFor(sample('9', 'Values Education'), '9'), { term: 'gmrcECR', final: 'FINAL' })
  assert.deepEqual(templateFor(sample('11', 'Oral Communication'), '11'), { term: 'sshsECR', final: 'sshsFINAL' })
})

test('patchSheet keeps the style and the formula of a cell', () => {
  const xml = '<row r="3"><c r="A3" s="7"/><c r="B3" s="8"><f>SUM(A1:A2)</f><v>0</v></c></row>'
  const out = patchSheet(xml, new Map([['A3', 'Cruz & Sons'], ['B3', { v: 12 }]]))
  assert.match(out, /<c r="A3" s="7" t="inlineStr"><is><t xml:space="preserve">Cruz &amp; Sons<\/t><\/is><\/c>/)
  assert.match(out, /<c r="B3" s="8"><f>SUM\(A1:A2\)<\/f><v>12<\/v><\/c>/)
})

test('a term sheet holds the names, scores and header of the class', async () => {
  const rec = sample('9', 'Mathematics')
  const bytes = await fillTerm(tpl('ECR'), { kind: 'ECR', rec, term: '1', table: termTable({ ...args(rec), term: '1' }), info, name: learnerName, testsById: new Map(), columnHps: E.columnHps })
  const zip = openZip(bytes)
  const xml = await zip.text('xl/worksheets/sheet1.xml')
  assert.match(xml, /Cruz, Juan D\./)
  assert.match(xml, /Reyes, Ana/)
  assert.match(xml, /Sta\. Ines IHS/)
  assert.match(xml, /<c r="F15"[^>]*><v>20<\/v>/) // highest possible score
  assert.match(xml, /<c r="F18"[^>]*><v>15<\/v>/) // the score of the first boy
  assert.match(xml, /<c r="C69"[^>]*t="inlineStr"/) // first girl starts the second list
  assert.ok(!zip.has('xl/calcChain.xml'))
  assert.match(await zip.text('xl/workbook.xml'), /fullCalcOnLoad="1"/)
})

test('a class the template cannot hold (learner with no sex) is left to the plain file', async () => {
  const rec = sample('9', 'Mathematics')
  const odd = [...learners, { id: 'c', sex: '', lastName: 'X', firstName: 'Y', middleName: '' }]
  const table = termTable({ ...args(rec), learners: odd, term: '1' })
  assert.equal(await fillTerm(tpl('ECR'), { kind: 'ECR', rec, term: '1', table, info, name: learnerName, testsById: new Map(), columnHps: E.columnHps }), null)
})

test('the final grades file fills the matching template', async () => {
  const rec = sample('11', 'Oral Communication')
  const bytes = await fillFinal(tpl('sshsFINAL'), { kind: 'sshsFINAL', rec, table: finalTable(args(rec)), info, name: learnerName })
  const xml = await openZip(bytes).text('xl/worksheets/sheet1.xml')
  assert.match(xml, /Cruz, Juan D\./)
})

test('a subject graded in parts: each part fills the term template, the combined grades fill the final file', async () => {
  const mapeh = E.cleanRecord({ parts: ['Music and Arts', 'PE and Health'] }, { classId: 'c', subject: 'MAPEH', grade: '9' })
  const partRecs = mapeh.parts.map((p) => E.cleanRecord(undefined, { classId: 'c', subject: p, grade: '9', fallbackPreset: 'skills' }))
  const part = await fillTerm(tpl('ECR'), { kind: 'ECR', rec: partRecs[0], term: '1', table: termTable({ ...args(partRecs[0]), term: '1' }), info: { ...info, subject: 'Music and Arts' }, name: learnerName, testsById: new Map(), columnHps: E.columnHps })
  assert.match(await openZip(part).text('xl/worksheets/sheet1.xml'), /Music and Arts/)
  const fin = await fillFinal(tpl('FINAL'), { kind: 'FINAL', rec: mapeh, table: groupTable({ ...args(mapeh), partRecs, term: 'final' }), info, name: learnerName })
  assert.match(await openZip(fin).text('xl/worksheets/sheet1.xml'), /Cruz, Juan D\./)
})
