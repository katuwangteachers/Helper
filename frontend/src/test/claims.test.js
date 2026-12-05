// comply C5: the independent-tool line is on About and Home, in Filipino, in the Terms, and no forbidden claim words are in the app texts.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DISCLAIMER, BRAND } from '../brand.js'
import { FIL } from '../lib/lang.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8')

test('the disclaimer says independent, not made/approved/endorsed by DepEd, and check outputs', () => {
  assert.match(DISCLAIMER, /independent tool/)
  assert.match(DISCLAIMER, /not made, approved or endorsed by the Department of Education \(DepEd\)/)
  assert.match(DISCLAIMER, /Check every output/)
})

test('it is shown on About and Home, through one component, with a Filipino line', () => {
  assert.match(read('components/AboutDialog.jsx'), /<Disclaimer/)
  assert.match(read('pages/HomePage.jsx'), /<Disclaimer/)
  assert.match(read('components/Disclaimer.jsx'), /t\(DISCLAIMER\)/)
  assert.ok(Object.hasOwn(FIL, DISCLAIMER))
})

test('the Terms carry the same statement', () => {
  assert.match(read('data/legal/terms-of-service.md'), /not made, approved or endorsed by the Department of Education \(DepEd\)/)
})

test('no unsupported claim words in the screens and brand texts', () => {
  const bad = /\b(DepEd[- ](approved|certified|compliant|endorsed by)|officially (approved|recognized)|guaranteed|error-free|100% accurate|trusted by|#1|best in)\b/i
  const files = ['brand.js', 'components/AboutDialog.jsx', 'pages/HomePage.jsx', 'components/LicensePlans.jsx', 'components/LicenseScreen.jsx', 'components/LegalGate.jsx', 'components/AuthScreens.jsx']
  for (const f of files) assert.doesNotMatch(read(f).replace(DISCLAIMER, ''), bad, f)
  assert.doesNotMatch(Object.values(BRAND).filter((v) => typeof v === 'string').join(' '), bad)
})
