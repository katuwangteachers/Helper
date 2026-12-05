// Importing an existing Excel class record (DepEd e-class record) into the Class record page.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as E from '../lib/ecr.js'
import { termTable } from '../lib/ecrSheet.js'
import { fillTerm } from '../lib/ecrTemplate.js'
import { learnerName } from '../lib/classes.js'
import { readRecordFiles, joinRecordReads, readRecordFile, parseTermSheet, matchLearners, applySheet, termOf, presetFor } from '../lib/ecrImport.js'

const tpl = (n) => new Uint8Array(readFileSync(new URL(`../templates/${n}.xlsx`, import.meta.url)))
const L = (id, last, first, middle = '', sex = 'M') => ({ id, classId: 'c', lastName: last, firstName: first, middleName: middle, sex })
const learners = [L('a', 'Cruz', 'Juan', 'Dela'), L('b', 'Reyes', 'Ana', '', 'F'), L('c', 'Santos', 'Mark', 'Lopez')]
const info = { region: 'IV-A', division: 'Rizal', schoolId: '1', school: 'Sta. Ines IHS', year: '2026-2027', grade: 'Grade 8', section: 'Kamagong', teacher: 'Ms. Reyes', subject: 'TLE' }
const ab = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength)

// A record with a few scores, written into the DepEd template the way the Download button does.
async function exported(grade, subject, kind, term = '1') {
  let rec = E.cleanRecord(undefined, { classId: 'c', subject, grade })
  const comps = E.compsOf(rec)
  const w = comps[0].key
  rec = E.setColumn(rec, term, w, 0, { hps: 20 }).rec
  rec = E.setColumn(rec, term, w, 1, { hps: 15 }).rec
  rec = E.setColumn(rec, term, 'ex', 0, { hps: 25 }).rec
  rec = E.setColumn(rec, term, 'ex', 2, { hps: 50 }).rec
  for (const [id, a, b, x, z] of [['a', 18, 12, 20, 40], ['b', 20, 15, 25, 49]]) {
    for (const [k, v] of [[`${w}0`, a], [`${w}1`, b], ['ex0', x], ['ex2', z]]) rec = E.setScore(rec, term, id, k, String(v))
  }
  const args = { rec, learners, testsById: new Map(), scoreBy: new Map(), schoolYear: '2026-2027', name: learnerName }
  const bytes = await fillTerm(tpl(kind), { kind, rec, term, table: termTable({ ...args, term }), info, name: learnerName, testsById: new Map(), columnHps: E.columnHps })
  return { rec, bytes }
}

test('term names: sheet names and titles', () => {
  assert.equal(termOf('TERM 1'), '1'); assert.equal(termOf('Term 2'), '2'); assert.equal(termOf('CLASS RECORD - FIRST TERM'), '1')
  assert.equal(termOf('third term'), '3'); assert.equal(termOf('FINAL GRADES'), ''); assert.equal(termOf('Sheet1'), '')
})

for (const [kind, grade, subject] of [['ECR', '8', 'Mathematics'], ['gmrcECR', '8', 'Values Education'], ['sshsECR', '11', 'General Mathematics']]) {
  test(`a downloaded ${kind} file reads back: columns, scores, header`, async () => {
    const { rec, bytes } = await exported(grade, subject, kind, '2')
    const { sheets } = await readRecordFile(ab(bytes))
    assert.equal(sheets.length, 1)
    const s = sheets[0]
    assert.equal(s.term, '2'); assert.equal(s.layout, E.layoutOf(rec.preset))
    assert.equal(s.info.section, 'Kamagong'); assert.match(s.info.grade, /8|11/)
    assert.deepEqual(s.comps.map((c) => c.key), E.compsOf(rec).map((c) => c.key))
    assert.equal(s.comps[0].hps[0], 20); assert.equal(s.comps[0].hps[1], 15)
    assert.deepEqual(s.comps.at(-1).hps, [25, null, 50])
    assert.equal(s.learners.length, 3) // the boys first (Cruz, Santos), then the girl (Reyes)
    assert.deepEqual(s.learners.map((r) => r.sex), ['M', 'M', 'F'])
    const ids = matchLearners(s.learners, learners).map((l) => l?.id)
    assert.deepEqual(ids, ['a', 'c', 'b'])
    // import into a fresh record: the same scores and the same grades as the record it was exported from
    const fresh = E.cleanRecord(undefined, { classId: 'c', subject, grade })
    const out = applySheet(fresh, '2', s, ids, { weights: true, grade })
    assert.ok(!out.error, out.error)
    assert.deepEqual(out.rec.terms['2'].scores, rec.terms['2'].scores)
    const grades = (r) => E.termRows(r, '2', learners, new Map(), new Map(), '2026-2027').map((x) => [x.initial, x.grade])
    assert.deepEqual(grades(out.rec), grades(rec))
    assert.equal(out.stats.scores, 8); assert.equal(out.stats.unmatched, 0)
  })
}

test('names are matched safely', () => {
  const rows = [{ name: 'CRUZ, JUAN, DELA' }, { name: 'REYES, ANA' }, { name: 'LOPEZ MARK SANTOS' }, { name: 'NOBODY, NEW' }]
  const got = matchLearners(rows, learners).map((l) => l?.id || null)
  assert.deepEqual(got, ['a', 'b', 'c', null]) // exact, no middle name, same words in another order, not in the class
  const twins = [L('x', 'Cruz', 'Juan', 'A'), L('y', 'Cruz', 'Juan', 'B')]
  assert.deepEqual(matchLearners([{ name: 'CRUZ, JUAN' }], twins), [null]) // two learners fit equally: never guess
  assert.deepEqual(matchLearners([{ name: 'Cruz, Juan, B' }], twins).map((l) => l?.id), ['y'])
  assert.deepEqual(matchLearners([{ name: 'DE LEÓN, JOSÉ' }], [L('z', 'De Leon', 'Jose')]).map((l) => l?.id), ['z']) // accents
})

test('applySheet skips what cannot be used and replaces the term', async () => {
  const { bytes } = await exported('8', 'Mathematics', 'ECR')
  const s = (await readRecordFile(ab(bytes))).sheets[0]
  s.learners[0].scores.ww0 = '25' // above 20
  s.learners[0].scores.ww1 = 'A' // not a number
  s.learners[2].scores.ww3 = '9' // column has no highest possible score
  let rec = E.cleanRecord(undefined, { classId: 'c', subject: 'Mathematics', grade: '8' })
  rec = E.setColumn(rec, '1', 'ww', 4, { hps: 10 }).rec
  rec = E.setScore(rec, '1', 'c', 'ww4', '7')
  const out = applySheet(rec, '1', s, ['a', 'c', 'b'])
  assert.equal(out.stats.tooHigh, 1); assert.equal(out.stats.notNumber, 1); assert.equal(out.stats.noColumn, 1)
  assert.equal(out.stats.replaced, 1) // the old score of learner c is counted, then removed
  assert.equal(out.rec.terms['1'].scores.c, undefined)
  assert.equal(out.rec.terms['1'].cols.ww[4].hps, '')
  assert.equal(rec.terms['1'].scores.c.ww4, 7) // the original record is not touched
  assert.ok(out.rec.termsUsed.includes('1'))
})

test('weights of the file: a known preset, or custom', () => {
  const rec = E.cleanRecord(undefined, { classId: 'c', subject: 'Mathematics', grade: '8' })
  assert.deepEqual(presetFor(rec, { layout: 'standard', weights: [20, 60, 20], split: [30, 30, 40] }, '8'), { preset: 'skills', weights: [20, 60, 20] })
  const odd = presetFor(rec, { layout: 'standard', weights: [25, 50, 25], split: [30, 30, 40] }, '8')
  assert.equal(odd.preset, 'custom')
  const out = applySheet(rec, '1', { layout: 'standard', weights: [25, 50, 25], split: [30, 30, 40], comps: [], learners: [] }, [], { weights: true, grade: '8' })
  assert.equal(out.rec.preset, 'custom'); assert.deepEqual(out.rec.weights, [25, 50, 25])
  assert.equal(presetFor(rec, { layout: 'standard', weights: null }, '8'), null)
})

test('a GMRC sheet cannot go into a standard record unless the setup is changed', async () => {
  const { bytes } = await exported('8', 'Values Education', 'gmrcECR')
  const s = (await readRecordFile(ab(bytes))).sheets[0]
  const std = E.cleanRecord({ preset: 'core' }, { classId: 'c', subject: 'Mathematics', grade: '8' })
  const out = applySheet(std, '1', s, ['a', 'c', 'b'])
  assert.equal(E.layoutOf(out.rec.preset), 'gmrc') // the record becomes GMRC / Values, as the file is
})

test('files that are not class records', async () => {
  assert.equal(parseTermSheet('Sheet1', [['Name', 'Score'], ['Ana', '90']]), null)
  await assert.rejects(readRecordFile(new Uint8Array([1, 2, 3, 4]).buffer), /not an Excel|Could not read/)
})

test('import pop-up texts have Filipino', async () => {
  const { translate } = await import('../lib/lang.js')
  for (const m of ['Import (Excel .xlsx)', 'Import class record', 'Go to {c}', 'Choose a term', 'Import {n} score(s)', 'This is not an Excel .xlsx file. Open it in Excel and use Save As .xlsx.',
    '{tn} already has {n} score(s). They will be replaced.', 'Two sheets are set to the same term. Choose a different term for one of them.']) assert.notEqual(translate('fil', m), m, m)
  assert.equal(translate('en', 'Import class record'), 'Import class record')
})

// The e-class download is one file for each term plus a final grades file: they are read as one.
test('readRecordFiles reads the term files together and skips a file with no term sheet', async () => {
  const one = async (kind, term) => ({ name: `T${term}.xlsx`, buffer: ab((await exported('8', 'Mathematics', kind, term)).bytes) })
  const a = await one('ECR', '1'), b = await one('ECR', '2')
  const r = await readRecordFiles([a, b, { name: 'bad.xlsx', buffer: new ArrayBuffer(8) }])
  assert.equal(r.files.length, 2)
  assert.deepEqual(r.sheets.map((s) => [s.term, s.from]), [['1', 'T1.xlsx'], ['2', 'T2.xlsx']])
  assert.deepEqual(r.skipped, ['bad.xlsx'])
  const j = joinRecordReads(r, await readRecordFiles([a]))
  assert.equal(j.sheets.length, 3)
  assert.equal(j.sheets[2].term, '')
  await assert.rejects(() => readRecordFiles([{ name: 'bad.xlsx', buffer: new ArrayBuffer(8) }]))
})
