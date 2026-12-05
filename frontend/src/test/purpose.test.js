// comply item 6 and 12: a purpose line under the learner form; the \"all-in-one\" claim is gone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIL } from '../lib/lang.js'
const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')

test('the learner form says why the data is kept, in both languages, and that ethnicity and LRN are optional', () => {
  const s = read('components/LearnerDialog.jsx')
  const m = /t\('(This is kept only in this class record[^']*)'\)/.exec(s)
  assert.ok(m, 'purpose line present')
  assert.match(m[1], /on this computer/); assert.match(m[1], /Ethnicity and LRN are optional/)
  assert.ok(FIL[m[1]], 'Filipino line')
})

test('no \"all-in-one\" claim in brand, About or the Filipino lines', () => {
  for (const f of ['brand.js', 'components/AboutDialog.jsx', 'lib/lang.js']) assert.doesNotMatch(read(f), /all-in-one/i, f)
  assert.ok(Object.hasOwn(FIL, 'A digital companion designed to make teachers’ administrative and instructional responsibilities simpler, more organized, and more manageable.'))
})
