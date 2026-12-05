// comply C3: legal texts, acceptance version, and the wiring of the first-run question.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LEGAL_VERSION, LEGAL_KEY, LEGAL_IDS, acceptedDay, cleanAccepted, needsAcceptance, makeAccepted, parseLegal, inlinePieces, countBlanks } from '../lib/legal.js'
import { FIL } from '../lib/lang.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8')
const FILES = ['terms-of-service', 'privacy-policy', 'refund-policy', 'local-storage-notice', 'price-and-fees']

test('acceptance: needed until this version is accepted by an adult; an old version asks again', () => {
  assert.equal(needsAcceptance(null), true)
  assert.equal(needsAcceptance({}), true)
  assert.equal(needsAcceptance('yes'), true)
  assert.equal(needsAcceptance([]), true)
  const a = makeAccepted(new Date('2026-12-05T01:02:03Z'))
  assert.deepEqual(a, { version: LEGAL_VERSION, at: '2026-12-05T01:02:03.000Z', adult: true })
  assert.equal(needsAcceptance(a), false)
  assert.equal(needsAcceptance({ ...a, adult: false }), true)
  assert.equal(needsAcceptance({ ...a, at: 'not a date' }), true)
  assert.equal(needsAcceptance(a, '2027-01-01'), true)
  assert.equal(cleanAccepted({ version: 5, at: a.at }), null)
})

test('parseLegal: headings, lists, tables, paragraphs; inline bold and blanks are marked, no HTML is made', () => {
  const b = parseLegal('# T\nline one\nline two\n\n## H\n- a\n- b\n1. **x** y\n\n| A | B |\n|---|---|\n| 1 | [FILL z] |\n')
  assert.deepEqual(b.map((x) => x.t), ['h1', 'p', 'h2', 'ul', 'ol', 'table'])
  assert.equal(b[1].text, 'line one line two')
  assert.deepEqual(b[5], { t: 'table', head: ['A', 'B'], rows: [['1', '[FILL z]']] })
  assert.deepEqual(inlinePieces('a **b** [DECIDE: 7] <i>c</i>').map((p) => p.k), ['text', 'b', 'text', 'todo', 'text'])
  assert.equal(inlinePieces('<script>x</script>')[0].s, '<script>x</script>')
  assert.equal(countBlanks('[FILL a] and [DECIDE: b] and [FILLER'), 2)
})

test('legal files: all five exist, are not empty, start with a title, and match the master copy in docs/legal when it is there', () => {
  assert.equal(LEGAL_IDS.length, FILES.length)
  for (const f of FILES) {
    const txt = read(`data/legal/${f}.md`)
    assert.match(txt, /^# .+/, f)
    assert.ok(parseLegal(txt).length >= 3, f)
    const master = path.join(here, '..', '..', 'docs', 'legal', `${f}.md`)
    if (fs.existsSync(master)) assert.equal(txt, fs.readFileSync(master, 'utf8'), `${f}: src/data/legal differs from docs/legal`)
  }
})

test('contact details in the legal files are the real ones, not blanks', () => {
  const all = FILES.map((f) => read(`data/legal/${f}.md`)).join('\n')
  assert.match(all, /katuwangteachers@gmail\.com/)
  assert.ok(!/deped\.gov\.ph/.test(all), 'a government address must not be in the public texts')
})

test('wiring: App asks once after sign-in, saves the acceptance as an app setting, declining signs out; About and Settings open the texts', () => {
  const app = read('App.jsx')
  assert.match(app, /needsAcceptance\(await getMeta\(LEGAL_KEY\)\)/)
  assert.match(app, /setMeta\(LEGAL_KEY, makeAccepted\(\)\)/)
  assert.match(app, /<LegalGate[\s\S]*?onDecline=\{onLogout\}/)
  assert.match(read('db/db.js'), new RegExp(`'${LEGAL_KEY}'`))
  assert.match(read('components/AboutDialog.jsx'), /onLegal/)
  assert.match(read('pages/SettingsPage.jsx'), /<LegalCard/)
  assert.match(read('pages/LicensePage.jsx'), /<LegalCard/)
  assert.match(read('components/LegalCard.jsx'), /<LegalDialog/)
  const gate = read('components/LegalGate.jsx')
  assert.doesNotMatch(gate, /<Modal/, 'the gate must not have a close button or Esc')
  assert.match(gate, /disabled=\{!ok\}/)
})

test('every new text has a Filipino line and keeps its placeholders', () => {
  const files = ['components/LegalGate.jsx', 'components/LegalCard.jsx', 'components/LegalDialog.jsx', 'pages/SettingsPage.jsx', 'components/AboutDialog.jsx']
  const skip = (k) => !/[A-Za-z]{4}/.test(k) || /^(label|title|subtitle|icon)$/.test(k)
  const want = ['Terms and Privacy', 'You accepted version {v} on {d}.']
  for (const f of files) for (const m of read(f).matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)) if (/Terms|Privacy|accept|Version|Before you start|Legal|Questions|Katuwang keeps|Read how|Read Terms|18 or older|Contact/.test(m[1])) want.push(m[1].replace(/\\'/g, "'"))
  for (const k of want) if (!skip(k)) assert.ok(Object.hasOwn(FIL, k), `no Filipino for "${k}"`)
  for (const k of ['Refund Policy', 'Privacy Policy', 'Terms of Service', 'Price and fees', 'What Katuwang stores on this device']) assert.ok(Object.hasOwn(FIL, k), k)
})

test('acceptedDay shows the local day in words, and nothing for a bad time', () => {
  assert.match(acceptedDay('2026-12-05T10:00:00.000Z', 'en-PH'), /December 5, 2026/)
  assert.equal(acceptedDay('nope'), '')
})
