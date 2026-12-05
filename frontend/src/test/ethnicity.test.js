import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeEthnicity, emptyLearner, cleanLearner, classStats, parseRoster, planImport } from '../lib/classes.js'
import { toApiLearner, fromApiLearner } from '../db/yearMap.js'
import { makeExcelTemplate } from '../lib/rosterFiles.js'

test('an ethnicity is kept as written; Non-IP words and dashes mean none', () => {
  assert.equal(normalizeEthnicity('  Ata-Manobo '), 'Ata-Manobo')
  assert.equal(normalizeEthnicity('Igorot'), 'Igorot')
  for (const v of ['IP', 'ip', 'Yes', 'Indigenous', 'Indigenous Peoples']) assert.equal(normalizeEthnicity(v), 'IP', v)
  for (const v of ['NIP', 'Non-IP', 'non ip', 'No', 'Not IP', '', null, undefined, '-', '??']) assert.equal(normalizeEthnicity(v), '', String(v))
})

test('a learner starts with no ethnicity, and it is cleaned and counted', () => {
  assert.equal(emptyLearner('c1').ethnicity, '')
  assert.equal(cleanLearner({ ...emptyLearner('c1'), lastName: 'A', ethnicity: ' non-ip ' }).ethnicity, '')
  const s = classStats([{ ethnicity: 'Ata-Manobo' }, { ethnicity: 'IP' }, { ethnicity: 'NIP' }, { ethnicity: '' }])
  assert.deepEqual([s.ip, s.nonIp], [2, 2])
})

test('the server gets and returns the ethnicity', () => {
  assert.equal(toApiLearner({ id: 'l1', lastName: 'A', firstName: 'B', ethnicity: 'IP' }).ethnicity, 'IP')
  assert.equal(toApiLearner({ id: 'l1', lastName: 'A', firstName: 'B', ethnicity: 'Igorot' }).ethnicity, 'Igorot')
  assert.equal(fromApiLearner({ id: 'l1', classId: 'c', lastName: 'A', firstName: 'B', middleName: '', lrn: '', sex: 'F', ethnicity: 'Ata-Manobo' }).ethnicity, 'Ata-Manobo')
  assert.equal(fromApiLearner({ id: 'l1', classId: 'c', lastName: 'A', firstName: 'B' }).ethnicity, '') // an older server
})

test('an imported list with an Ethnicity or IP column is read', () => {
  const a = parseRoster('Last name,First name,Middle name,LRN,Sex,Ethnicity\nCruz,Juan,S,123456789012,M,Ata-Manobo\nReyes,Maria,L,,F,Non-IP\nSoto,Ana,,,F,\n')
  assert.deepEqual(a.rows.map((r) => r.ethnicity), ['Ata-Manobo', '', ''])
  const b = parseRoster('Surname,Given name,IP\nCruz,Juan,Yes\nReyes,Maria,No')
  assert.deepEqual(b.rows.map((r) => r.ethnicity), ['IP', ''])
  const c = parseRoster('Cruz, Juan S., 123456789012, M, IP\nReyes, Maria L., 123456789013, F, Non-IP')
  assert.deepEqual(c.rows.map((r) => [r.sex, r.ethnicity, r.lrn]), [['M', 'IP', '123456789012'], ['F', '', '123456789013']])
  const d = parseRoster('Cruz, Juan S., 123456789012, IP, M')
  assert.deepEqual([d.rows[0].sex, d.rows[0].ethnicity], ['M', 'IP'])
  assert.deepEqual(planImport(a.rows, []).add.map((r) => r.ethnicity), ['Ata-Manobo', '', ''])
})

test('the Excel template has an Ethnicity column', () => {
  const bytes = makeExcelTemplate([{ lastName: 'Cruz', firstName: 'Juan', middleName: '', lrn: '', sex: 'M', ethnicity: 'IP' }])
  assert.ok(bytes && bytes.length > 100)
})
