import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { readRosterFile, parseDepEdName, makeExcelTemplate, makeMasterListDocx, findClassFor } from '../src/lib/rosterFiles.js'

const fx = (n) => new Uint8Array(fs.readFileSync(new URL(`./fx/${n}`, import.meta.url)))

test('names: LAST, FIRST, MIDDLE and the untidy forms', () => {
  assert.deepEqual(parseDepEdName('ABANILLA,RAINDYLL MAR, PRIAS'), { lastName: 'ABANILLA', firstName: 'RAINDYLL MAR', middleName: 'PRIAS', note: '' })
  assert.equal(parseDepEdName('BOHOL,RAMIL, -').middleName, '')
  assert.equal(parseDepEdName('VILLA ,MARK LEE, OCIEL').lastName, 'VILLA')
  const dot = parseDepEdName('DELOS SANTOS. BEVERLY OLIVAR')
  assert.equal(dot.lastName, 'DELOS SANTOS'); assert.equal(dot.firstName, 'BEVERLY OLIVAR'); assert.ok(dot.note)
  const none = parseDepEdName('RAMIREZ MARIO DUANO')
  assert.equal(none.lastName, 'RAMIREZ'); assert.ok(none.note)
  assert.equal(parseDepEdName('NAHIL,MA. CHRISTINE, DESALISA').firstName, 'MA. CHRISTINE')
})

test('Senior High SF1 (.xlsx): two header rows, track, semester, sex column, total rows skipped', async () => {
  const r = await readRosterFile(fx('shs.xlsx'), 'shs.xlsx')
  assert.equal(r.kind, 'sf1'); assert.equal(r.rows.length, 4)
  assert.equal(r.info.grade, '11'); assert.equal(r.info.section, 'ABM-A'); assert.equal(r.info.semester, '1st')
  assert.equal(r.info.schoolYear, '2026-2027'); assert.match(r.info.track, /ABM/)
  assert.deepEqual(r.rows.map((x) => x.sex), ['M', 'M', 'F', 'F'])
  assert.equal(r.rows[2].middleName, '') // "-" means no middle name
})

test('same SF1 saved as old .xls reads the same', async () => {
  const a = await readRosterFile(fx('shs.xlsx'), 'a.xlsx'), b = await readRosterFile(fx('shs.xls'), 'a.xls')
  assert.deepEqual(b.rows, a.rows); assert.equal(b.info.section, 'ABM-A')
})

test('Elementary SF1: no sex column, boys then "TOTAL MALE" then girls', async () => {
  const r = await readRosterFile(fx('elem.xlsx'), 'elem.xlsx')
  assert.deepEqual(r.rows.map((x) => x.sex), ['M', 'M', 'F']); assert.equal(r.info.grade, '4'); assert.equal(r.info.section, 'Mabini')
})

test('plain Excel list with Last name, First name columns', async () => {
  const r = await readRosterFile(fx('plain.xlsx'), 'plain.xlsx')
  assert.equal(r.kind, 'excel'); assert.deepEqual(r.rows.map((x) => [x.lastName, x.firstName, x.sex]), [['Aquino', 'Liza', 'F'], ['Bautista', 'Tomas', 'M']])
})

test('Class Master List (.docx): header text, LRN with newline, odd names', async () => {
  const r = await readRosterFile(fx('master.docx'), 'master.docx')
  assert.equal(r.kind, 'docx'); assert.equal(r.rows.length, 5)
  assert.equal(r.info.grade, '12'); assert.equal(r.info.section, 'YAKAL'); assert.equal(r.info.adviser, 'MA. YANESSA A. CARIÑOSO')
  const ram = r.rows.find((x) => x.lastName === 'RAMIREZ'); assert.equal(ram.lrn, '165516150038'); assert.equal(ram.sex, 'M')
  assert.equal(r.rows.find((x) => x.lastName === 'DELOS SANTOS').sex, 'F')
})

test('templates read back exactly', async () => {
  const L = [{ lastName: 'Ñ & <x>', firstName: 'B C', middleName: 'D', lrn: '123456789012', sex: 'M' }, { lastName: 'A', firstName: 'E', middleName: '', lrn: '123456789013', sex: 'F' }]
  const strip = (rows) => rows.map(({ lastName, firstName, middleName, lrn, sex }) => ({ lastName, firstName, middleName, lrn, sex }))
  assert.deepEqual(strip((await readRosterFile(makeExcelTemplate(L), 'x.xlsx')).rows), L)
  const d = await readRosterFile(makeMasterListDocx({ grade: '8', section: 'Molave', adviser: 'Ana', schoolYear: '2026-2027', learners: L }), 'x.docx')
  assert.deepEqual(strip(d.rows), L); assert.equal(d.info.section, 'Molave')
})

test('class match is by grade and section, ignoring case', () => {
  const classes = [{ id: 'c1', grade: '8', section: 'Molave' }]
  assert.equal(findClassFor({ grade: '8', section: 'MOLAVE' }, classes)?.id, 'c1')
  assert.equal(findClassFor({ grade: '12', section: 'YAKAL' }, classes), null)
})

test('bad files give plain messages', async () => {
  await assert.rejects(readRosterFile(new Uint8Array([0x50, 0x4b, 1, 2]), 'x.docx'), /Could not read/)
  await assert.rejects(readRosterFile(new Uint8Array([1]), 'old.doc'), /Save As/)
})

import { learnerName, middleInitials } from '../src/lib/classes.js'
test('middle name shows as initials: DELA ROSA -> DR.', () => {
  assert.equal(middleInitials('DELA ROSA'), 'DR.')
  assert.equal(middleInitials('Prias'), 'P.')
  assert.equal(middleInitials('MA. LUZ'), 'ML.')
  assert.equal(middleInitials(''), '')
  assert.equal(learnerName({ lastName: 'CUARE', firstName: 'LORIE JANE', middleName: 'DELA ROSA' }), 'CUARE, LORIE JANE DR.')
  assert.equal(learnerName({ lastName: 'BOHOL', firstName: 'RAMIL', middleName: '' }), 'BOHOL, RAMIL')
})
