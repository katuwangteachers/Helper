// ecrprev S6: District and School Head in the school profile, and on the printed sheets.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toApiSchool, fromApiSchool, schoolIsEmpty } from '../db/yearMap.js'
import { emptySchool, normalizeSchool, cleanSchool } from '../lib/school.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')

test('the profile starts with an empty District and School Head, and an old profile gets them', () => {
  const e = emptySchool()
  assert.equal(e.district, ''); assert.equal(e.schoolHead, ''); assert.equal(e.schoolHeadDesignation, '')
  const old = normalizeSchool({ schoolName: 'Rizal ES', division: 'Laguna' })
  assert.equal(old.district, ''); assert.equal(old.schoolHead, '')
})

test('both fields are trimmed, sent to the server and read back', () => {
  const p = cleanSchool({ ...emptySchool(), schoolName: 'X', district: '  Calamba North ', schoolHead: ' Juan Dela Cruz ', schoolHeadDesignation: ' Principal II ' })
  assert.equal(p.district, 'Calamba North'); assert.equal(p.schoolHead, 'Juan Dela Cruz'); assert.equal(p.schoolHeadDesignation, 'Principal II')
  const api = toApiSchool(p)
  assert.equal(api.district, 'Calamba North'); assert.equal(api.schoolHead, 'Juan Dela Cruz')
  const back = fromApiSchool({ ...api, hasLogo: false }, {}, '', '2026-2027')
  assert.equal(back.district, 'Calamba North'); assert.equal(back.schoolHead, 'Juan Dela Cruz'); assert.equal(back.schoolHeadDesignation, 'Principal II')
})

test('a school with only a District or a School Head is not "empty"', () => {
  assert.equal(schoolIsEmpty({ district: 'North' }, {}), false)
  assert.equal(schoolIsEmpty({ schoolHead: 'Juan' }, {}), false)
  assert.equal(schoolIsEmpty({}, {}), true)
})

test('the School page, the sheets and the Filipino lines use them', () => {
  const page = read('pages/SchoolPage.jsx')
  assert.match(page, /onChange=\{set\('district'\)\}/); assert.match(page, /onChange=\{set\('schoolHead'\)\}/); assert.match(page, /schoolHeadDesignation/)
  for (const f of ['components/EcrPrint.jsx', 'components/AttendancePrint.jsx']) {
    const src = read(f)
    assert.match(src, /school\.schoolHead/)
    if (f.includes('EcrPrint')) assert.match(src, /school\.district/) // the official SF2 has no Region / Division / District boxes
  }
  assert.match(read('components/DescRecord.jsx'), /school\.schoolHead/)
  const fil = read('lib/lang.js')
  for (const k of ["'District'", "'School Head'", "'School Head name'"]) assert.ok(fil.includes(k), k)
})
