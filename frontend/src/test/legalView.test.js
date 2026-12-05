// comply C3b: the drawing helpers of the legal pop-up.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LEGAL_IDS } from '../lib/legal.js'
import { LEGAL_ICONS, splitTitle, splitLead, readMinutes, nextTab } from '../lib/legalView.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8')

test('splitTitle: title, product and the draft note; [DATE] is dropped', () => {
  assert.deepEqual(splitTitle('Terms of Service - Katuwang   (draft v0.2, [DATE])'), { title: 'Terms of Service', sub: 'Katuwang', meta: 'draft v0.2' })
  assert.deepEqual(splitTitle('Price and fees'), { title: 'Price and fees', sub: '', meta: '' })
})

test('splitLead: a bold lead-in becomes the clause title', () => {
  assert.deepEqual(splitLead('**What it is.** A program.'), { lead: 'What it is.', rest: 'A program.' })
  assert.deepEqual(splitLead('Plain text'), { lead: '', rest: 'Plain text' })
})

test('readMinutes is at least 1; nextTab wraps and handles Home/End', () => {
  assert.equal(readMinutes('a b c'), 1)
  assert.equal(readMinutes('word '.repeat(650)), 3)
  assert.equal(nextTab(LEGAL_IDS, 'price', 'ArrowDown'), 'terms')
  assert.equal(nextTab(LEGAL_IDS, 'terms', 'ArrowUp'), 'price')
  assert.equal(nextTab(LEGAL_IDS, 'refund', 'End'), 'price')
  assert.equal(nextTab(LEGAL_IDS, 'refund', 'a'), null)
})

test('every legal document has an icon that exists in Icons.jsx', () => {
  const icons = read('components/Icons.jsx')
  for (const k of LEGAL_IDS) assert.match(icons, new RegExp(`^  ${LEGAL_ICONS[k]}: '`, 'm'), k)
})

test('gate: still no close button, Esc does nothing, focus rules kept', () => {
  const g = read('components/LegalGate.jsx')
  assert.match(g, /useDialogFocus\(box\)/)
  assert.match(g, /aria-modal="true"/)
  assert.ok(!/Escape/.test(g))
  assert.match(g, /onClick=\{onDecline\}/)
})
