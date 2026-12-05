import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSf1Template, makeExcelTemplate, readRosterFile, sf1TemplateName } from '../src/lib/rosterFiles.js'
import { openZip } from '../src/lib/zip.js'
import { middleInitials, learnerName } from '../src/lib/classes.js'

const L = (lastName, firstName, middleName, lrn, sex) => ({ lastName, firstName, middleName, lrn, sex })
const learners = [
  L('Santos', 'Juan', 'Dela Rosa', '109522180001', 'M'),
  L('Cruz', 'Pedro', '', '109522180002', 'M'),
  L('Nuñez', 'Sophia Lexi', '', '109522180035', 'F'),
  L('Oli', 'Ariana', 'Dela Rosa', '109522180032', 'F'),
  L('Reyes & Co', 'Ana <Mae>', 'Ma. Luz', '109522180040', 'F'),
]
const info = { schoolId: '123456', schoolName: 'Rizal "NHS" & Sons', schoolYear: '2026-2027', grade: '8', section: 'Molave', adviser: 'Ana Reyes' }

test('SF1 template reads back as an SF1: class, boys and girls, names, LRN, sex', async () => {
  const bytes = makeSf1Template({ ...info, learners })
  const r = await readRosterFile(bytes, 'SF1-Grade_8_-_Molave.xlsx')
  assert.equal(r.kind, 'sf1')
  assert.equal(r.info.grade, '8')
  assert.equal(r.info.section, 'Molave')
  assert.equal(r.info.adviser, 'Ana Reyes')
  assert.equal(r.info.schoolYear, '2026-2027')
  assert.equal(r.info.schoolId, '123456')
  assert.equal(r.info.schoolName, 'Rizal "NHS" & Sons')
  assert.equal(r.rows.length, 5)
  assert.deepEqual(r.rows.map((x) => x.sex), ['M', 'M', 'F', 'F', 'F'])
  assert.deepEqual(r.rows.map((x) => x.lrn), learners.map((x) => x.lrn))
  assert.equal(r.rows[0].lastName, 'SANTOS')
  assert.equal(r.rows[0].firstName, 'JUAN')
  assert.equal(r.rows[0].middleName, 'DELA ROSA')
  assert.equal(r.rows[2].lastName, 'NUÑEZ')
  assert.equal(r.rows[4].lastName, 'REYES & CO')
  assert.equal(r.rows[4].firstName, 'ANA <MAE>')
  assert.equal(r.rows.filter((x) => x.warning).length, 0)
})

test('SF1 template with no learners and no school: blank rows, nothing imported, no crash', async () => {
  const bytes = makeSf1Template({})
  await assert.rejects(() => readRosterFile(bytes, 'SF1.xlsx'), /No learner list/)
  const r = await readRosterFile(makeSf1Template({ grade: '12', section: 'Yakal' }), 'x.xlsx').catch((e) => e)
  assert.ok(r instanceof Error)
})

test('SF1 template: an empty School ID does not take the next label as its value', async () => {
  const r = await readRosterFile(makeSf1Template({ grade: '7', section: 'A', learners: [L('A', 'B', '', '109522180001', 'M')] }), 'SF1.xlsx')
  assert.equal(r.info.schoolId, '')
  assert.equal(r.info.schoolName, '')
  assert.equal(r.info.section, 'A')
  assert.equal(r.info.grade, '7')
})

test('Kindergarten and file name', async () => {
  const r = await readRosterFile(makeSf1Template({ grade: 'K', section: 'Sampaguita', learners: [L('A', 'B', '', '', 'F')] }), 'SF1.xlsx')
  assert.equal(r.info.grade, 'K')
  assert.equal(sf1TemplateName('Grade 8 - Molave'), 'SF1-Grade_8_-_Molave.xlsx')
  assert.equal(sf1TemplateName(), 'SF1-template.xlsx')
})

test('Excel template still reads back after sharing the packager', async () => {
  const r = await readRosterFile(makeExcelTemplate(learners), 'learners.xlsx')
  assert.equal(r.rows.length, 5)
  assert.equal(r.rows[3].middleName, 'Dela Rosa')
  assert.ok(openZip(makeExcelTemplate(learners)).has('xl/styles.xml'))
})

test('middle initials: one letter per word', () => {
  assert.equal(middleInitials('DELA ROSA'), 'DR.')
  assert.equal(middleInitials('Dela Rosa'), 'DR.')
  assert.equal(middleInitials('PRIAS'), 'P.')
  assert.equal(middleInitials('MA. LUZ'), 'ML.')
  assert.equal(middleInitials('DE LOS SANTOS'), 'DLS.')
  assert.equal(middleInitials('Anne-Marie'), 'AM.')
  assert.equal(middleInitials('D.R.'), 'DR.')
  assert.equal(middleInitials('Z.'), 'Z.')
  assert.equal(middleInitials('Ñoño'), 'Ñ.')
  assert.equal(middleInitials(''), '')
  assert.equal(middleInitials('-'), '')
  assert.equal(middleInitials(undefined), '')
  assert.equal(learnerName({ lastName: 'OLI', firstName: 'ARIANA', middleName: 'DELA ROSA' }), 'OLI, ARIANA DR.')
  assert.equal(learnerName({ lastName: 'NUÑEZ', firstName: 'SOPHIA LEXI', middleName: '' }), 'NUÑEZ, SOPHIA LEXI')
})
