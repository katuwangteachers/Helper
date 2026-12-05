import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as C from '../src/lib/classes.js'
import * as S from '../src/lib/classStore.js'

test('class label, validation and sorting', () => {
  assert.equal(C.classLabel({ grade: '8', section: ' Rizal ' }), 'Grade 8 - Rizal')
  assert.equal(C.classError({ id: '', grade: '', section: 'A' }), 'Choose a grade level.')
  assert.equal(C.classError({ id: '', grade: '8', section: ' ' }), 'Type the section name.')
  assert.equal(C.classError({ id: '', grade: '8', section: 'rizal' }, [{ id: 'x', grade: '8', section: 'Rizal' }]), 'This class already exists.')
  assert.equal(C.classError({ id: 'x', grade: '8', section: 'Rizal' }, [{ id: 'x', grade: '8', section: 'Rizal' }]), '')
  const s = C.sortClasses([{ grade: '10', section: 'B' }, { grade: '8', section: 'B' }, { grade: '8', section: 'A' }, { grade: 'K', section: 'Z' }])
  assert.deepEqual(s.map((c) => c.grade + c.section), ['KZ', '8A', '8B', '10B'])
})

test('learner clean, name, errors', () => {
  const l = C.cleanLearner({ lastName: '  Dela   Cruz ', firstName: 'Juan', middleName: 'santos', lrn: '1234-5678 9012', sex: 'male' })
  assert.equal(l.lastName, 'Dela Cruz'); assert.equal(l.lrn, '123456789012'); assert.equal(l.sex, 'M')
  assert.equal(C.learnerName(l), 'Dela Cruz, Juan S.')
  assert.equal(C.learnerError({ ...l, lrn: '123' }), 'An LRN has 12 digits. Leave it empty if you do not have it yet.')
  assert.match(C.learnerError({ id: 'b', ...l }, [{ id: 'a', lrn: '123456789012' }]), /same LRN/)
  assert.equal(C.learnerError({ id: 'a', ...l }, [{ id: 'a', lrn: '123456789012' }]), '')
})

test('sorting and stats', () => {
  const list = [
    { lastName: 'Reyes', firstName: 'Maria', sex: 'F', lrn: '' },
    { lastName: 'Cruz', firstName: 'Juan', sex: 'M', lrn: '123456789012' },
    { lastName: 'Abad', firstName: 'Ana', sex: 'F', lrn: '' },
  ]
  assert.deepEqual(C.sortLearners(list).map((l) => l.lastName), ['Abad', 'Cruz', 'Reyes'])
  assert.deepEqual(C.sortLearners(list, true).map((l) => l.lastName), ['Cruz', 'Abad', 'Reyes'])
  assert.deepEqual(C.classStats(list), { total: 3, boys: 1, girls: 2, noLrn: 2 })
})

test('parse: header csv, tab paste from Excel, plain names', () => {
  const a = C.parseRoster('Last name,First name,Middle name,LRN,Sex\nDela Cruz,Juan,Santos,123456789012,M\nReyes,Maria,,12345,Female\n')
  assert.equal(a.hadHeader, true)
  assert.equal(a.rows.length, 2)
  assert.deepEqual([a.rows[0].lastName, a.rows[0].firstName, a.rows[0].middleName, a.rows[0].lrn, a.rows[0].sex], ['Dela Cruz', 'Juan', 'Santos', '123456789012', 'M'])
  assert.equal(a.rows[1].sex, 'F'); assert.match(a.rows[1].warning, /12 digits/)

  const b = C.parseRoster('Cruz\tJuan\tA.\t123456789012\tM\nReyes\tMaria\tL.\t\tF')
  assert.equal(b.hadHeader, false)
  assert.deepEqual(b.rows.map((r) => [r.lastName, r.firstName, r.middleName, r.sex]), [['Cruz', 'Juan', 'A.', 'M'], ['Reyes', 'Maria', 'L.', 'F']])

  const c = C.parseRoster('Cruz, Juan\nJuan A. Reyes\n\nSantos')
  assert.deepEqual(c.rows.map((r) => [r.lastName, r.firstName, r.middleName]), [['Cruz', 'Juan', ''], ['Reyes', 'Juan', 'A.'], ['Santos', '', '']])
  assert.match(c.rows[2].warning, /first name/)

  const d = C.parseRoster('Name\n"Cruz, Juan A."\n')
  assert.deepEqual([d.rows[0].lastName, d.rows[0].firstName, d.rows[0].middleName], ['Cruz', 'Juan', 'A.'])
  assert.deepEqual(C.parseRoster('  \n').rows, [])
  assert.equal(C.splitLine('a,"b,c",d', ',').length, 3)
})

test('plan import skips duplicates', () => {
  const existing = [{ lastName: 'Cruz', firstName: 'Juan', middleName: '', lrn: '123456789012' }, { lastName: 'Abad', firstName: 'Ana', middleName: '', lrn: '' }]
  const rows = C.parseRoster('Cruz,Juan,,123456789012\nAbad,Ana\nReyes,Maria,,123456789013\nReyes,Maria,,123456789013').rows
  const p = C.planImport(rows, existing)
  assert.equal(p.add.length, 1); assert.equal(p.skipped.length, 3)
})

test('store: save, list by year, learners, delete class removes learners', async () => {
  const a = await S.saveClass({ id: '', schoolYear: '2026-2027', grade: '8', section: ' Rizal ', adviser: '' })
  await S.saveClass({ id: '', schoolYear: '2026-2027', grade: '7', section: 'Bonifacio', adviser: '' })
  await S.saveClass({ id: '', schoolYear: '2025-2026', grade: '8', section: 'Old', adviser: '' })
  const list = await S.listClasses('2026-2027')
  assert.deepEqual(list.map((c) => c.section), ['Bonifacio', 'Rizal'])
  assert.equal(a.section, 'Rizal')
  const added = await S.addLearners(a.id, C.parseRoster('Cruz,Juan,,123456789012,M\nReyes,Maria').rows)
  assert.equal(added.length, 2)
  assert.equal((await S.listAllLearners()).length, 2)
  await S.deleteLearner(added[0].id)
  assert.equal((await S.listAllLearners()).length, 1)
  await S.deleteClass(a.id)
  assert.equal((await S.listAllLearners()).length, 0)
  assert.equal((await S.listClasses('2026-2027')).length, 1)
})
