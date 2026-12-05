import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { put, get, getAll, remove, byIndex, getMeta, setMeta, exportAll, importAll, clear, newId } from '../src/db/db.js'
import { resetDatabase, setLegacyIndexedDb } from './db-mock.mjs'

beforeEach(resetDatabase)

test('migrates existing browser data to the shared database', async () => {
  const restore = setLegacyIndexedDb({ profile: [{ id: 'school', schoolName: 'Legacy School' }] })
  try {
    assert.equal((await get('profile', 'school')).schoolName, 'Legacy School')
  } finally {
    restore()
  }
})

test('put/get/remove', async () => {
  await put('classes', { id: 'c1', name: 'Grade 6 - Rizal', schoolYear: '2026-2027' })
  assert.equal((await get('classes', 'c1')).name, 'Grade 6 - Rizal')
  await remove('classes', 'c1')
  assert.equal(await get('classes', 'c1'), undefined)
})

test('index lookup', async () => {
  await put('learners', { id: 'l1', classId: 'c1', name: 'A' })
  await put('learners', { id: 'l2', classId: 'c2', name: 'B' })
  await put('learners', { id: 'l3', classId: 'c1', name: 'C' })
  const rows = await byIndex('learners', 'byClass', 'c1')
  assert.deepEqual(rows.map((r) => r.id).sort(), ['l1', 'l3'])
})

test('meta defaults and save', async () => {
  assert.equal(await getMeta('theme', 'light'), 'light')
  await setMeta('theme', 'dark')
  assert.equal(await getMeta('theme'), 'dark')
})

test('export then import restores data', async () => {
  await put('learners', { id: 'l1', classId: 'c1', name: 'A' })
  await put('learners', { id: 'l2', classId: 'c2', name: 'B' })
  await put('learners', { id: 'l3', classId: 'c1', name: 'C' })
  const snap = await exportAll()
  assert.equal(snap.app, 'katuwang')
  await clear('learners')
  assert.equal((await getAll('learners')).length, 0)
  await importAll(snap)
  assert.equal((await getAll('learners')).length, 3)
})

test('import rejects a wrong file', async () => {
  await assert.rejects(() => importAll({ app: 'other' }), /not a Katuwang backup/)
})

test('newId is unique', () => {
  assert.notEqual(newId('t'), newId('t'))
})
