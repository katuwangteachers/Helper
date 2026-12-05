import test from 'node:test'
import assert from 'node:assert/strict'
import { readRosterFile, niceClassFromInfo, makeSf1Template, makeExcelTemplate } from '../lib/rosterFiles.js'
import { classError, planImport } from '../lib/classes.js'

const L = (last, first, sex) => ({ lastName: last, firstName: first, middleName: '', lrn: '', sex })

test('three SF1 files each name their own class and learners', async () => {
  const files = [['8', 'Kamagong', [L('Cruz', 'Ana', 'F'), L('Reyes', 'Ben', 'M')]], ['8', 'Molave', [L('Soto', 'Cris', 'M')]], ['9', 'Lawaan', [L('Diaz', 'Eva', 'F'), L('Go', 'Fe', 'F'), L('Ito', 'Gil', 'M')]]]
  const got = []
  for (const [grade, section, learners] of files) {
    const bytes = await makeSf1Template({ schoolYear: '2026-2027', grade, section, learners })
    const r = await readRosterFile(bytes, `SF1-${section}.xlsx`)
    got.push({ ...niceClassFromInfo(r.info), n: planImport(r.rows, []).add.length })
  }
  assert.deepEqual(got.map((g) => [g.grade, g.section, g.n]), [['8', 'Kamagong', 2], ['8', 'Molave', 1], ['9', 'Lawaan', 3]])
})

test('a plain Excel list has no class name, so the dialog asks for it; batch clashes are caught', async () => {
  const r = await readRosterFile(await makeExcelTemplate([L('Cruz', 'Ana', 'F')]), 'list.xlsx')
  assert.equal(r.info.grade, '')
  const made = [{ grade: '8', section: 'Kamagong' }]
  assert.equal(classError({ id: '', grade: '8', section: 'kamagong' }, made), 'This class already exists.') // same file dropped twice
  assert.equal(classError({ id: '', grade: '', section: 'X' }, made), 'Choose a grade level.')
  assert.equal(classError({ id: '', grade: '8', section: 'Molave' }, made), '')
})
