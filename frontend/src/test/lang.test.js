import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIL, LANGS, cleanLang, translate, makeT } from '../lib/lang.js'
import { PAGES, TOOLS, SECTIONS, headOf, pageText } from '../nav.js'
import { BRAND } from '../brand.js'
import fs from 'node:fs'

test('cleanLang keeps fil, everything else is English', () => {
  assert.equal(cleanLang('fil'), 'fil')
  assert.equal(cleanLang('en'), 'en')
  assert.equal(cleanLang(undefined), 'en')
  assert.equal(cleanLang('xx'), 'en')
  assert.deepEqual(LANGS.map((l) => l.id), ['en', 'fil'])
})

test('translate: Filipino when known, English as it is when missing or in English', () => {
  assert.equal(translate('fil', 'Home'), 'Simula')
  assert.equal(translate('en', 'Home'), 'Home')
  assert.equal(translate('fil', 'Some text nobody translated'), 'Some text nobody translated')
  assert.equal(makeT('fil')('School'), 'Paaralan')
  assert.equal(translate('fil', 'toString'), 'toString') // no prototype keys
})

test('every menu text of nav.js and the brand words has a Filipino line', () => {
  const need = new Set()
  for (const p of Object.values(PAGES)) { need.add(p.label); need.add(p.title); need.add(p.subtitle); if (p.hint) need.add(p.hint) }
  for (const t of TOOLS) { need.add(t.name); need.add(t.description) }
  for (const s of SECTIONS) { need.add(s.label); need.add(s.description) }
  for (const v of BRAND.verbs) need.add(v.word)
  need.add(BRAND.positioning)
  const missing = [...need].filter((s) => FIL[s] === undefined)
  assert.deepEqual(missing, [])
})

test('headOf and pageText follow the language', () => {
  const t = makeT('fil')
  const h = headOf('check', t)
  assert.equal(h.title, 'Suriin ang mga papel')
  assert.equal(h.crumbs[0].label, 'Simula')
  assert.equal(h.crumbs[1].label, 'Tagasuri ng Pagsusulit')
  assert.equal(headOf('report-saved', t).title, 'Mga Resulta ng Pagsusulit')
  assert.equal(headOf('check').title, 'Check the papers') // default stays English
  assert.equal(pageText('settings', t).label, 'Mga Setting')
})

test('Filipino lines are not empty and none repeats a key with trailing spaces', () => {
  for (const [k, v] of Object.entries(FIL)) {
    assert.ok(v && v.trim() === v && k.trim() === k, k)
  }
})

test('s28c: grade labels, dialogs and page messages have Filipino', () => {
  assert.equal(translate('fil', 'Grade 8'), 'Baitang 8')
  assert.equal(translate('fil', 'Grade 8 - Rizal'), 'Baitang 8 - Rizal')
  assert.equal(translate('fil', 'Kindergarten - Sampaguita'), 'Kinder - Sampaguita')
  assert.equal(translate('fil', 'Kindergarten'), 'Kinder')
  assert.equal(translate('en', 'Grade 8'), 'Grade 8')
  for (const m of ['Choose a grade level.', 'Type the section name.', 'This class already exists.', 'Type the last name.', 'Type the first name.',
    'An LRN has 12 digits. Leave it empty if you do not have it yet.', 'Another learner in this class has the same LRN.',
    'Could not save. Please try again.', 'Could not open your saved classes.']) {
    assert.notEqual(translate('fil', m), m, m)
  }
})

test('s28c batch 2: import notes, skip reasons and file messages have Filipino', async () => {
  const { translateNote } = await import('../lib/lang.js')
  assert.equal(translateNote('fil', 'No first name. LRN is not 12 digits'), 'Walang pangalan. Hindi 12 digit ang LRN')
  assert.equal(translateNote('fil', 'No LRN'), 'Walang LRN')
  assert.equal(translateNote('en', 'No LRN'), 'No LRN')
  assert.equal(translateNote('fil', ''), '')
  for (const m of ['Same LRN as another learner', 'Already in the list', 'That file is too big.', 'No learners were found in that file.',
    'Old .doc files cannot be read. In Word, choose Save As and pick .docx.',
    'No learner list found in that file. I look for a header row with LRN and NAME (or Last name and First name).']) {
    assert.notEqual(translate('fil', m), m, m)
  }
})

test('s28c batch 3a: Test page texts, part summaries and test errors have Filipino', async () => {
  const { testError, partSummary, PART_TYPES, MC_CHOICES, TAG_STYLES, emptyTest, emptyPart } = await import('../lib/tests.js')
  const mk = (type, extra = {}) => ({ ...emptyPart(type), ...extra })
  const KEEP = ['Multiple choice', 'Word pool'] // kept in English on purpose (DepEd test words)
  for (const x of [...PART_TYPES, ...MC_CHOICES, ...TAG_STYLES]) if (!KEEP.includes(x.label)) assert.notEqual(translate('fil', x.label), x.label, x.label)
  assert.equal(translate('fil', 'Term 2'), 'Termino 2')
  assert.equal(translate('en', 'Term 2'), 'Term 2')
  assert.equal(translate('fil', 'Multiple choice (A-D)'), 'Multiple choice (A-D)')
  assert.match(translate('fil', partSummary(mk('pool', { useOnce: true }))), /isang beses/)
  assert.notEqual(translate('fil', partSummary(mk('tf'))), partSummary(mk('tf')))
  assert.notEqual(translate('fil', testError({ classId: '', parts: [mk('mc')] })), 'Choose a class.')
  assert.notEqual(translate('fil', testError({ classId: 'c', parts: [] })), 'Add at least one part.')
  const big = { classId: 'c', parts: [mk('mc', { count: 101 })] }
  const e = testError(big)
  assert.ok(e && translate('fil', e) !== e, e)
  const pool = { classId: 'c', parts: [mk('pool', { count: 12, useOnce: true })] }
  const e2 = testError(pool)
  assert.ok(e2 && translate('fil', e2) !== e2, e2)
  assert.equal(translate('fil', 'Untitled test'), 'Pagsusulit na walang pamagat')
  void emptyTest
})

test('s28c batch 3b: key problems and set texts have Filipino', async () => {
  const { parseKeyString, emptyTest, emptyPart } = await import('../lib/tests.js')
  const base = emptyTest('c', '2026-2027', '1')
  const test = { ...base, parts: [{ ...emptyPart('mc'), count: 3 }] }
  const r = parseKeyString(test, 'AZ')
  assert.ok(r.problems.length >= 2)
  for (const m of r.problems) assert.notEqual(translate('fil', m), m, m)
  const r2 = parseKeyString(test, 'ABCDE')
  for (const m of r2.problems) assert.notEqual(translate('fil', m), m, m)
  assert.match(translate('fil', 'Shuffle Set {L} again?'), /\{L\}/)
  assert.equal(translate('en', 'Shuffle Set {L} again?'), 'Shuffle Set {L} again?')
})

test('s28c batch 3c: competency texts, levels and item range problems have Filipino', async () => {
  const { LEVELS, parseItemRanges } = await import('../lib/tests.js')
  for (const l of LEVELS) assert.notEqual(translate('fil', l), l, l)
  const r = parseItemRanges('abc, 99', 10)
  assert.equal(r.problems.length, 2)
  for (const m of r.problems) assert.notEqual(translate('fil', m), m, m)
  assert.match(translate('fil', 'Item {x} is in more than one competency. Each item should have one.'), /\{x\}/)
})

test('s28c batch 3d: TOS texts and file messages have Filipino', () => {
  for (const m of ['Old Word (.doc) files cannot be read here. Save the file as .docx (Word: File, Save As), or copy the TOS table and paste it in the box below.',
    'That PDF has no text in it (it may be a scan or a picture). Copy the table and paste it instead.', 'Drop your TOS or competency list here, or',
    'That Excel file has no cells with text.', 'That file is empty.', 'That file is too big (over 8 MB).', 'Use this TOS', 'Replace TOS',
    'Make the test {n} items (changes the last part)', 'This replaces the {n} competency now on the test.']) {
    assert.notEqual(translate('fil', m), m, m)
  }
  assert.equal(translate('fil', 'competency / competencies').split(' / ').length, 2)
})

test('s28c batch 4: Print page labels and errors have Filipino', async () => {
  const { ARRANGEMENTS, BUBBLE_SIZES, printError } = await import('../lib/sheet.js')
  const { emptyTest } = await import('../lib/tests.js')
  for (const x of [...ARRANGEMENTS, ...BUBBLE_SIZES]) assert.notEqual(translate('fil', x.label), x.label, x.label)
  assert.notEqual(translate('fil', printError(null)), printError(null))
  const none = { ...emptyTest('c', '2026-2027', '1'), parts: [] }
  assert.notEqual(translate('fil', printError(none)), printError(none))
  const e = 'Set B, C needs a new shuffle. Open Test, go to Sets and press Shuffle again.'
  assert.notEqual(translate('fil', e), e)
  assert.equal(translate('en', e), e)
})

test('s28c batch 5: Check page texts, library messages and flags with a changing part have Filipino', async () => {
  const { saveBlocker } = await import('../lib/scores.js')
  for (const b of [saveBlocker({ isKey: true }), saveBlocker({ test: null }), saveBlocker({ test: {} }), saveBlocker({ test: {}, read: { match: 0.2 } }), saveBlocker({ test: {}, read: { match: 1 } })]) {
    assert.notEqual(translate('fil', b), b, b)
  }
  const { readFlags } = await import('../lib/read.js')
  const items = Array.from({ length: 10 }, (_, i) => ({ status: i < 4 ? 'blank' : i < 7 ? 'double' : 'light' }))
  const fl = readFlags({ match: 1, items })
  assert.equal(fl.length, 3)
  for (const f of fl) assert.notEqual(translate('fil', f), f, f)
  for (const f of ['The photo is small (about 120 dpi). Bubbles may be hard to read. Take it closer or scan at 200 dpi or more.',
    'Only 4 of the 6 black squares were found. The missing ones were guessed.',
    'The marks are off by 1.5 mm on average. The paper may be bent or the photo skewed.']) {
    const out = translate('fil', f)
    assert.notEqual(out, f); assert.doesNotMatch(out, /\{n\}/)
  }
  assert.match(translate('fil', 'The photo is small (about 120 dpi). Bubbles may be hard to read. Take it closer or scan at 200 dpi or more.'), /120/)
  for (const m of ['Waiting', 'Not read', 'Place the corners by hand', 'Whose paper?', 'Type or choose a name…', 'Use this as the answer key', 'Item', 'Corner', 'Use these corners', '{n} right', '{n} fixed by you']) {
    assert.notEqual(translate('fil', m), m, m)
  }
  assert.equal(translate('en', 'Waiting'), 'Waiting')
})

test('s28c batch 6a: Test results remarks and page texts have Filipino, levels stay English', async () => {
  const { REMARKS } = await import('../lib/results.js')
  for (const r of Object.values(REMARKS)) if (r !== 'Excused') assert.notEqual(translate('fil', r), r, r)
  for (const m of ['Result slips', 'Print class result', '{n} without a score', 'Print {n} slip', 'Print {n} slips']) assert.notEqual(translate('fil', m), m, m)
  assert.equal(translate('fil', 'Mastered'), 'Natutuhan') // the item-analysis chips say Natutuhan; MpsPage shows the DepEd level names untranslated (see 6c)
  assert.equal(translate('en', 'Passed'), 'Passed')
})

test('s28c batch 6b: Item analysis labels, verdicts, notes and KR-20 texts have Filipino', async () => {
  const { difficultyLabel, discriminationLabel, MIN_PAPERS } = await import('../lib/itemAnalysis.js')
  const { reliabilityLabel } = await import('../lib/reliability.js')
  for (const p of [0.1, 0.3, 0.5, 0.7, 0.9]) assert.notEqual(translate('fil', difficultyLabel(p)), difficultyLabel(p))
  for (const d of [0.5, 0.35, 0.25, 0.1, -0.1]) assert.notEqual(translate('fil', discriminationLabel(d)), discriminationLabel(d))
  for (const r of [0.95, 0.85, 0.75, 0.65, 0.55, 0.1]) assert.notEqual(translate('fil', reliabilityLabel(r)), reliabilityLabel(r))
  for (const v of ['Keep', 'Revise', 'Discard']) assert.notEqual(translate('fil', v), v)
  for (const n of ['Nobody chose C: replace that choice.', 'Nobody chose B, C: replace those choices.', 'More learners chose B than the key (A). Check the key.',
    `Needs at least ${MIN_PAPERS} checked papers for a verdict.`, `KR-20 needs at least ${MIN_PAPERS} checked papers (there are 3).`,
    'Almost everyone got it right.', 'Negative discrimination: the lower group did better. Check the key.']) {
    const o = translate('fil', n); assert.notEqual(o, n, n); assert.doesNotMatch(o, /\{[a-z]\}/, n)
  }
  assert.match(translate('fil', 'More learners chose B than the key (A). Check the key.'), /B.*\(A\)/)
})

test('s28c batch 6c: MPS page group names, headings and notes have Filipino; level names stay English', async () => {
  const { GROUPS, LEVELS } = await import('../lib/mps.js')
  for (const g of GROUPS) assert.notEqual(translate('fil', g.label), g.label, g.label)
  for (const l of LEVELS) if (l.label !== 'Mastered') assert.equal(translate('fil', l.label), l.label) // 'Mastered' is also an item-analysis word with a Filipino line; MpsPage prints l.label without tr()
  assert.doesNotMatch(fs.readFileSync(new URL('../pages/MpsPage.jsx', import.meta.url), 'utf8'), /tr\(l\.label\)/, 'level names must stay untranslated on the MPS page')
  for (const m of ['Score spread', 'Needs help first', 'Trend across tests', 'Sections compared', 'Unknown class', 'No grade', 'Unknown learner', 'All terms', '{n} papers']) assert.notEqual(translate('fil', m), m, m)
  assert.equal(translate('fil', 'Grade 8 - Rizal'), 'Baitang 8 - Rizal')
})

test('s28c batch 6d: Competencies page texts have Filipino, English unchanged', async () => {
  for (const m of ['Reteach first', 'Reteach', 'Competency mastered', 'Intervention list', 'Below mastery', 'Below mastery in', 'Status', '% correct', 'Right', 'few items', '(No competency)',
    'items with no competency', 'Mastery mark (%)', 'All tests ({n})', '{n} below mastery', '{n} competencies', '{n} items', '{n} item', 'Learners below mastery ({a} of {b})',
    'Everyone is at or above the mastery mark ({p}%).', 'No learner is below the mastery mark in any competency.', 'Download competencies (CSV)', 'Download intervention list (Excel CSV)',
    '{n} paper saved with no answer key', '{n} typed scores or absent marks (no answers)', '{n} papers of a set that needs a new shuffle', '{n} learners to help', '{n} checked papers used']) {
    assert.notEqual(translate('fil', m), m, m)
  }
  assert.match(translate('fil', 'Learners below mastery ({a} of {b})'), /\{a\}.*\{b\}/)
  assert.equal(translate('en', 'Reteach first'), 'Reteach first')
  assert.equal(translate('fil', 'Term 2'), 'Termino 2')
})

test('s28c batch 7a: Class record page texts have Filipino, numbered errors follow rules', () => {
  for (const m of ['Setup and weights', 'Download (Excel .xlsx)', 'Final grade', 'Average of {n} parts', 'Part of {s}: open it', 'Add to empty columns', '1 test of this term is not in the record yet.',
    '{n} tests of this term are not in the record yet.', 'Choose or type a subject', 'Choose or type a learning area', 'In this class', 'Remove empty records', 'Remove empty records ({n})', 'Empty records', 'Remove empty record', 'Could not remove the empty records.', 'Could not read the saved data.',
    'Could not save. Check that Katuwang is still running, then type the score again.', 'This subject does not run in Term {n}. Change it in Setup and weights.']) assert.notEqual(translate('fil', m), m, m)
  const a = translate('fil', '3 test(s) found no empty column. Tap a column to choose the test yourself.')
  assert.match(a, /^3 pagsusulit/); assert.doesNotMatch(a, /\{n\}/)
  const b = translate('fil', '2 pasted value(s) were not used (not a number, above the highest possible score, or no column there).')
  assert.match(b, /^2 idinikit/)
  assert.equal(translate('en', 'Final grade'), 'Final grade')
})

test('s28c batch 7b: Class record sheet and pop-up texts have Filipino, number errors follow rules', () => {
  for (const m of ['Initial grade', 'Term grade', 'Descriptor', 'Fill from a test (optional)', 'Clear column', 'Clear', 'Score out of {n}', 'Version and weights', 'My own weights',
    'Terms this subject runs', 'Tick at least one term.', 'Use numbers from 0 to 100.', 'Type the score.', 'Delete the checked score', 'Absent']) assert.notEqual(translate('fil', m), m, m)
  assert.match(translate('fil', 'The weights must add up to 100 (now 90).'), /90/)
  assert.match(translate('fil', 'The score cannot be more than 37.5.'), /37\.5/)
  assert.doesNotMatch(translate('fil', 'The score cannot be more than 20.'), /\{n\}/)
  assert.equal(translate('en', 'Term grade'), 'Term grade')
})

test('s28c batch 7c: Kindergarten record, Backup and Settings texts have Filipino', async () => {
  const { COUNTED } = await import('../lib/backup.js')
  const { MODES, rowProblems } = await import('../lib/transmute.js')
  for (const c of COUNTED) assert.notEqual(translate('fil', c.label), c.label, c.label)
  for (const m of MODES) if (m.value !== 'deped') assert.notEqual(translate('fil', m.label), m.label, m.label)
  for (const p of [...rowProblems([]), ...rowProblems([['x', '1']]), ...rowProblems([['5', '70']]), ...rowProblems([['0', '70'], ['0', '80']])]) assert.notEqual(translate('fil', p), p, p)
  for (const m of ['This is not a Katuwang backup file.', 'This backup file has no data in it.', 'Back up', 'Restore', 'today', 'yesterday', 'Add competencies', 'Mark everyone', 'Clear all',
    'Type the competency.', 'This term already has that competency.', 'Use these', 'Passing mark', 'Grade transmutation']) assert.notEqual(translate('fil', m), m, m)
  assert.match(translate('fil', '3 days ago'), /^3 /)
  assert.match(translate('fil', 'The backup file is damaged (scores).'), /scores/)
  assert.equal(translate('en', 'Back up'), 'Back up')
})

test('s18: phone camera texts have Filipino, including every live status line', async () => {
  const { frameStatus } = await import('../lib/liveCheck.js')
  const lines = ['Use phone camera', 'Upload photos or PDF', 'Phone camera', 'Starting the camera…', 'Take the photo', 'Done', '1 photo added', '{n} photos added',
    'No camera was found on this device.', 'The camera is blocked. Allow the camera for this page in the browser, or add photos from the file box.',
    'Looking for the sheet. Fit the whole sheet in the frame, flat and well lit.', 'Almost. Keep all four corners and the middle of both long sides in view.', 'Move a little closer.', 'Good photo. Hold still, then press the shutter.']
  for (const m of lines) assert.notEqual(translate('fil', m), m, m)
  const blank = frameStatus({ data: new Uint8ClampedArray(100 * 100).fill(120), width: 100, height: 100, gray: true })
  assert.ok(lines.includes(blank.text))
})

test('import sheet: the paste-from-clipboard texts have Filipino', () => {
  for (const m of ['Paste from clipboard', 'Screenshot the sheet, then press Ctrl + V', 'There is no picture on the clipboard. Take a screenshot (Win + Shift + S), then paste it here.',
    'This browser did not allow reading the clipboard. Click here and press Ctrl + V instead.']) assert.notEqual(translate('fil', m), m, m)
})
