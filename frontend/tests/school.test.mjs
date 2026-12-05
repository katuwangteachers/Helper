import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { defaultSchoolYear, schoolYearOptions, emptySchool, isSchoolComplete, cleanSchool, headerLines, SCHOOL_ID, QUARTERS } from '../src/lib/school.js'
import { put, get } from '../src/db/db.js'
import { resetDatabase } from './db-mock.mjs'

beforeEach(resetDatabase)

test('school year opens in June', () => {
  assert.equal(defaultSchoolYear(new Date(2026, 11, 1)), '2026-2027') // Dec 2026
  assert.equal(defaultSchoolYear(new Date(2027, 2, 15)), '2026-2027') // Mar 2027
  assert.equal(defaultSchoolYear(new Date(2027, 4, 31)), '2026-2027') // May 31 2027
  assert.equal(defaultSchoolYear(new Date(2027, 5, 1)), '2027-2028')  // Jun 1 2027
})

test('year options keep a saved odd year', () => {
  const d = new Date(2026, 11, 1)
  assert.deepEqual(schoolYearOptions(d), ['2025-2026', '2026-2027', '2027-2028'])
  assert.equal(schoolYearOptions(d, '2019-2020')[0], '2019-2020')
  assert.equal(schoolYearOptions(d, '2026-2027').length, 3)
})

test('done only needs a school name', () => {
  assert.equal(isSchoolComplete(emptySchool()), false)
  assert.equal(isSchoolComplete({ ...emptySchool(), schoolName: '   ' }), false)
  assert.equal(isSchoolComplete({ ...emptySchool(), schoolName: 'Sample School' }), true)
  assert.equal(isSchoolComplete(null), false)
})

test('clean trims text, keeps logo and ids', () => {
  const c = cleanSchool({ ...emptySchool(), schoolName: '  A School ', teacherName: ' T ', logo: 'data:x' })
  assert.equal(c.schoolName, 'A School')
  assert.equal(c.teacherName, 'T')
  assert.equal(c.logo, 'data:x')
  assert.equal(c.id, SCHOOL_ID)
})

test('letterhead lines', () => {
  const l = headerLines({ ...emptySchool(), schoolName: 'S', division: 'D', region: 'R', address: ' Addr ' , schoolYear: '2026-2027' })
  assert.deepEqual(l, { name: 'S', place: 'D, R', address: 'Addr', term: 'S.Y. 2026-2027' })
  assert.equal(headerLines({ ...emptySchool(), division: 'D' }).place, 'D')
})

test('four quarters, values 1 to 4', () => {
  assert.deepEqual(QUARTERS.map((q) => q.value), ['1', '2', '3', '4'])
})

test('profile saves and loads, merge keeps new fields', async () => {
  await put('profile', cleanSchool({ ...emptySchool(), schoolName: 'Saved School', quarter: '3' }))
  const row = await get('profile', SCHOOL_ID)
  assert.equal(row.schoolName, 'Saved School')
  const merged = { ...emptySchool(), ...{ id: SCHOOL_ID, schoolName: 'Old' } } // an older save missing fields
  assert.equal(merged.quarter, '1')
  assert.equal(row.quarter, '3')
})
