import test from 'node:test'
import assert from 'node:assert/strict'
import * as D from '../lib/ecrDesc.js'
import * as E from '../lib/ecr.js'
import { summaryRows } from '../lib/ecrSheet.js'
import { ecrWorkbook } from '../lib/ecrXlsx.js'
import { openZip } from '../lib/zip.js'

const base = () => D.cleanDesc(null, { classId: 'k1', subject: 'Language' })
const L = (id, sex = 'M') => ({ id, classId: 'k1', lastName: id.toUpperCase(), firstName: 'X', sex })
const name = (l) => `${l.lastName}, ${l.firstName}`
const withComps = (text = 'Names colors\nCounts to 10\nListens to a story', term = '1') => D.addCompetencies(base(), term, text).rec
const ids = (r, term = '1') => r.terms[term].comps.map((c) => c.id)

test('Kindergarten and Grade 1 are descriptive, Grade 2 is not', () => {
  for (const g of ['K', '1']) assert.ok(E.isDescriptiveGrade(g))
  assert.ok(!E.isDescriptiveGrade('2'))
  assert.equal(D.descId('k1', 'Reading and Literacy'), 'ecd:k1:reading-and-literacy')
  assert.notEqual(D.descPrefix('k1'), E.ecrPrefix('k1'))
})

test('competencies: one per line, bullets dropped, duplicates and the limit skipped', () => {
  const out = D.addCompetencies(base(), '1', '1. Names colors\n- Counts to 10\n\n  Names   colors  \n3D shapes')
  assert.deepEqual(out.rec.terms['1'].comps.map((c) => c.name), ['Names colors', 'Counts to 10', '3D shapes'])
  assert.equal(out.added, 3); assert.equal(out.skipped, 1)
  assert.deepEqual(out.rec.terms['2'].comps, [])
  const many = D.addCompetencies(base(), '1', Array.from({ length: 35 }, (_, i) => `Skill ${i}`).join('\n'))
  assert.equal(many.rec.terms['1'].comps.length, D.MAX_COMPS); assert.equal(many.skipped, 5)
})

test('rename, remove and the ids never repeat', () => {
  let r = withComps()
  const [a, b] = ids(r)
  assert.ok(D.renameCompetency(r, '1', a, '  ').error)
  assert.ok(D.renameCompetency(r, '1', a, 'counts TO 10').error)
  r = D.renameCompetency(r, '1', a, 'Names the colors').rec
  assert.equal(r.terms['1'].comps[0].name, 'Names the colors')
  r = D.setMark(r, '1', 'a', b, 'D')
  r = D.removeCompetency(r, '1', b)
  assert.equal(r.terms['1'].comps.length, 2); assert.deepEqual(r.terms['1'].marks, {})
  r = D.addCompetencies(r, '1', 'New one').rec
  assert.ok(!ids(r).slice(0, 2).includes(ids(r)[2])); assert.equal(new Set(ids(r)).size, 3)
})

test('marks: tap order, set, clear, bad codes ignored', () => {
  assert.deepEqual(['', 'B', 'D', 'C'].map(D.nextMark), ['B', 'D', 'C', ''])
  let r = withComps()
  const [a] = ids(r)
  r = D.setMark(r, '1', 'x', a, 'B'); assert.equal(r.terms['1'].marks.x[a], 'B')
  assert.equal(D.setMark(r, '1', 'x', a, 'Z'), r); assert.equal(D.setMark(r, '1', 'x', 'c99', 'B'), r)
  r = D.setMark(r, '1', 'x', a, ''); assert.deepEqual(r.terms['1'].marks, {})
  r = D.setAllMarks(r, '1', ['x', 'y'], a, 'C'); assert.equal(D.marksIn(r, '1', a), 2)
})

test('term rating needs every competency; the average rounds half up', () => {
  let r = withComps()
  const [a, b, c] = ids(r)
  r = D.setMark(r, '1', 'x', a, 'C'); r = D.setMark(r, '1', 'x', b, 'C')
  let row = D.ratingRow(r, '1', 'x')
  assert.equal(row.level, null); assert.deepEqual([row.done, row.total], [2, 3])
  r = D.setMark(r, '1', 'x', c, 'D'); row = D.ratingRow(r, '1', 'x') // (3+3+2)/3 = 2.67
  assert.equal(row.level.code, 'C')
  r = D.setMark(r, '1', 'y', a, 'B'); r = D.setMark(r, '1', 'y', b, 'D'); r = D.setMark(r, '1', 'y', c, 'C') // 2
  assert.equal(D.ratingRow(r, '1', 'y').level.code, 'D')
  let two = D.addCompetencies(base(), '1', 'One\nTwo').rec
  const [p, q] = ids(two)
  two = D.setMark(D.setMark(two, '1', 'z', p, 'B'), '1', 'z', q, 'D') // 1.5 -> Developing
  assert.equal(D.ratingRow(two, '1', 'z').level.code, 'D')
  assert.equal(D.ratingRow(base(), '1', 'z').level, null) // no competencies
})

test('final rating: average of the terms that run, blank until all are in', () => {
  let r = base()
  for (const t of ['1', '2', '3']) r = D.addCompetencies(r, t, 'Skill').rec
  const put = (rec, t, code) => D.setMark(rec, t, 'x', ids(rec, t)[0], code)
  r = put(r, '1', 'C'); r = put(r, '2', 'D')
  assert.equal(D.finalRows(r, [L('x')])[0].level, null)
  r = put(r, '3', 'D') // (3+2+2)/3 = 2.33 -> D
  const f = D.finalRows(r, [L('x')])[0]
  assert.equal(f.level.code, 'D'); assert.deepEqual(f.terms.map((l) => l.code), ['C', 'D', 'D'])
  const two = D.setTermsUsed(put(r, '3', ''), ['1', '2']) // Term 3 not run, mark cleared
  assert.equal(D.finalRows(two, [L('x')])[0].level.code, 'C') // (3+2)/2 = 2.5 rounds up
})

test('cleanDesc keeps good data and drops what no longer fits', () => {
  const saved = { subject: ' Language ', termsUsed: ['1', '3'], terms: { 1: { next: 2, comps: [{ id: 'c1', name: ' Names  colors ' }, { id: 'c1', name: 'dup' }, { id: 'c2', name: '' }], marks: { a: { c1: 'D', c9: 'B' }, b: { c1: 'Q' } } } } }
  const r = D.cleanDesc(saved, { classId: 'k1', subject: 'x' })
  assert.equal(r.subject, 'Language'); assert.deepEqual(r.termsUsed, ['1', '3'])
  assert.deepEqual(r.terms['1'].comps, [{ id: 'c1', name: 'Names colors' }]); assert.deepEqual(r.terms['1'].marks, { a: { c1: 'D' } })
  assert.equal(r.terms['1'].next, 2); assert.deepEqual(r.terms['2'], { comps: [], marks: {}, next: 1 })
  assert.deepEqual(D.cleanDesc({ termsUsed: [] }, { classId: 'k1', subject: 'x' }).termsUsed, ['1', '2', '3'])
  assert.deepEqual(D.setTermsUsed(r, []).termsUsed, ['1', '3'])
})

test('tables: same shape as the numeric record, boys first, summary by level', () => {
  let r = withComps()
  const [a, b, c] = ids(r)
  for (const [lid, codes] of [['m1', 'CCC'], ['m2', 'BBD'], ['f1', 'DDD']]) [a, b, c].forEach((id, i) => { r = D.setMark(r, '1', lid, id, codes[i]) })
  const learners = [L('f1', 'F'), L('m1'), L('m2')]
  const t = D.descTermTable({ rec: r, term: '1', learners, name })
  assert.deepEqual(t.head[0].map((h) => h.t), ['No.', "LEARNER'S NAME", 'Names colors', 'Counts to 10', 'Listens to a story', 'Rating', 'Descriptor'])
  assert.equal(t.widths.length, t.head[0].length)
  assert.deepEqual(t.body.map((x) => x.band || x.cells[1]), ['MALE', 'M1, X', 'M2, X', 'FEMALE', 'F1, X'])
  assert.deepEqual(t.body[1].cells, [1, 'M1, X', 'C', 'C', 'C', 'C', 'Consistent'])
  assert.deepEqual(t.body[2].cells.slice(2), ['B', 'B', 'D', 'B', 'Beginning'])
  assert.deepEqual(t.summary.counts.map((x) => [x.range, ...x.n]), [['B', 1, 0, 1], ['D', 0, 1, 1], ['C', 1, 0, 1]])
  const rows = summaryRows(t.summary)
  assert.deepEqual(rows[0], ['Descriptor', 'Code', 'Male', 'Female', 'Total']); assert.equal(rows.length, 4) // no average row
  const f = D.descFinalTable({ rec: r, learners, name })
  assert.deepEqual(f.head[0].map((h) => h.t), ['No.', "LEARNER'S NAME", 'Term 1', 'Term 2', 'Term 3', 'Final rating', 'Descriptor'])
  assert.equal(f.body[1].cells.at(-1), '') // terms 2 and 3 are empty: no final yet
})

test('the numeric summary still has its average row', () => {
  const rows = summaryRows({ counts: [{ label: 'Advancing', range: '90-100', n: [1, 0, 1] }], average: [90, null, 90] })
  assert.equal(rows[0][1], 'Scale'); assert.deepEqual(rows.at(-1), ['Average grade', '', 90, '', 90])
})

test('Excel file of a descriptive sheet opens and keeps the names', async () => {
  const r = withComps('Names <colors> & shapes')
  const table = D.descTermTable({ rec: r, term: '1', learners: [L('m1')], name })
  const bytes = ecrWorkbook([{ name: 'Term 1', title: 'CLASS RECORD: TERM 1', lines: ['Kindergarten - A', D.legend()], table, sign: [] }])
  const zip = openZip(bytes)
  const xml = await zip.text('xl/worksheets/sheet1.xml')
  assert.ok(xml.includes('Names &lt;colors&gt; &amp; shapes')); assert.ok(xml.includes('C = Consistent')) // the legend line
  assert.ok(xml.includes('Rating') && xml.includes('M1, X'))
  assert.match(D.legend(), /B = Beginning, D = Developing, C = Consistent/)
})
