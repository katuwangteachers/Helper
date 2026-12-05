import test from 'node:test'
import assert from 'node:assert/strict'
import { TERMS, DESIGNATIONS, emptySchool, normalizeSchool, composeAddress, cleanSchool, headerLines, isSchoolComplete } from '../src/lib/school.js'
import { searchOptions } from '../src/lib/psgc.js'

const D = new Date(2026, 11, 1)

test('terms: three, Term 1 to Term 3', () => {
  assert.deepEqual(TERMS.map((t) => t.en), ['Term 1', 'Term 2', 'Term 3'])
  const s = emptySchool(D)
  assert.equal(s.term, '1')
  assert.equal('quarter' in s, false)
})

test('an old profile: quarter becomes term, nothing else is lost', () => {
  const old = { id: 'school', schoolName: 'Rizal HS', quarter: '2', address: 'Purok 3, Poblacion', region: 'Region X', logo: 'data:x' }
  const p = normalizeSchool(old, D)
  assert.equal(p.term, '2')
  assert.equal('quarter' in p, false)
  assert.equal(p.schoolName, 'Rizal HS')
  assert.equal(p.logo, 'data:x')
  assert.equal(p.street, 'Purok 3, Poblacion') // old one-line address kept
  assert.equal(cleanSchool(p).address, 'Purok 3, Poblacion')
  assert.equal(normalizeSchool({ quarter: '4' }, D).term, '3')
  assert.equal(normalizeSchool({ quarter: 'x' }, D).term, '1')
  assert.equal(normalizeSchool({ term: '9' }, D).term, '1')
  assert.equal(normalizeSchool({ term: '3', quarter: '1' }, D).term, '3')
  assert.equal(normalizeSchool(null, D).term, '1')
})

test('a new profile keeps its own street line on the next load', () => {
  const saved = { ...emptySchool(D), schoolName: 'A', term: '3', street: 'Rizal St.', address: 'Rizal St.' }
  const p = normalizeSchool(saved, D)
  assert.equal(p.street, 'Rizal St.')
  assert.equal(p.term, '3')
})

test('composeAddress', () => {
  const base = { street: 'Rizal St.', barangay: 'Poblacion', city: 'Bangued', province: 'Abra', region: 'Cordillera Administrative Region (CAR)' }
  assert.equal(composeAddress(base), 'Rizal St., Brgy. Poblacion, Bangued, Abra')
  assert.equal(composeAddress({ ...base, barangay: 'Barangay 12' }), 'Rizal St., Barangay 12, Bangued, Abra')
  assert.equal(composeAddress({ ...base, street: '' }), 'Brgy. Poblacion, Bangued, Abra')
  // no province: ends with the region
  assert.equal(composeAddress({ city: 'City of Makati', region: 'National Capital Region (NCR)', barangay: 'Bel-Air' }), 'Brgy. Bel-Air, City of Makati, NCR')
  assert.equal(composeAddress({ street: ' x ' }), 'x')
  assert.equal(composeAddress({ region: 'Region X' }), '')
  assert.equal(composeAddress({}), '')
})

test('cleanSchool builds the address line; header lines use it', () => {
  const p = cleanSchool({ ...emptySchool(D), schoolName: ' A ', city: ' Bangued ', province: 'Abra', street: '', division: 'Abra', region: 'CAR' })
  assert.equal(p.schoolName, 'A')
  assert.equal(p.address, 'Bangued, Abra')
  const l = headerLines({ ...p, schoolYear: '2026-2027' })
  assert.equal(l.address, 'Bangued, Abra')
  assert.equal(l.year, 'S.Y. 2026-2027')
  assert.equal(l.place, 'Abra, CAR')
  assert.equal(isSchoolComplete(p), true)
})

test('designation search', () => {
  const opts = DESIGNATIONS.map((d) => ({ id: d, label: d }))
  const t3 = searchOptions(opts, 'teacher iii').map((o) => o.label)
  assert.equal(t3[0], 'Teacher III')
  assert.ok(t3.includes('Master Teacher III') && t3.includes('Head Teacher III'))
  assert.ok(searchOptions(opts, 'principal').length >= 5)
  assert.ok(searchOptions(opts, 'guidance').map((o) => o.label).includes('Guidance Counselor I'))
  assert.equal(new Set(DESIGNATIONS).size, DESIGNATIONS.length)
})
