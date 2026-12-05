// ecrprev S5: the class record preview can hold several sheets (Term 1-3, Final) in one go.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FIL } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('the Print preview button opens with the sheet on screen chosen, and the bar lets the teacher add more', () => {
  const src = rd('pages/RecordPage.jsx')
  assert.match(src, /setPicked\(\[tab\]\); setPreview\(true\)/)
  assert.match(src, /<div className="ecr-multi">/)
  assert.match(src, /version=\{sheets\.join\(','\)\}/)
  assert.match(src, /next\.length \? next : cur/) // the last chosen sheet cannot be switched off
  assert.match(src, /TABS\.filter\(\(t\) => t === 'final' \|\| rec\.termsUsed\.includes\(t\)\)/) // only sheets the subject runs
})

test('PrintPreview cuts each document of an ecr-multi root on its own and measures again when the version changes', () => {
  const src = rd('components/PrintPreview.jsx')
  assert.match(src, /classList\.contains\('ecr-multi'\)/)
  assert.match(src, /setPages\(null\)/)
  assert.match(src, /\[version\]/)
})

test('the new texts have a Filipino line', () => {
  for (const k of ['Sheets to print', 'All sheets']) assert.ok(FIL[k], k)
})
