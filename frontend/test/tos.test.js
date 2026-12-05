import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readTosFile, detectColumns, buildTos, toCompetencies, gridFromText, levelOf, headerKind, makeTosExport, makeTosTemplate } from '../src/lib/tos.js'
import { emptyTest, resizeParts, cleanTest, emptyPart, totalItems, mergedCompetencies } from '../src/lib/tests.js'
import { readXlsx } from '../src/lib/xlsx.js'

const fx = (n) => readFileSync(new URL(`./fx/${n}`, import.meta.url))
const load = async (n) => { const b = fx(n); const r = await readTosFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), n); const d = detectColumns(r.grid); return { ...r, d, built: buildTos(r.grid, d) } }

test('header words and levels', () => {
  assert.equal(headerKind('Learning Competency'), 'name')
  assert.equal(headerKind('Competency Code'), 'code')
  assert.equal(headerKind('No. of Items'), 'count')
  assert.equal(headerKind('Item Placement'), 'items')
  assert.equal(headerKind('Items'), 'items')
  assert.equal(headerKind('Cognitive Level'), 'level')
  assert.equal(headerKind('Applying'), 'levelcol')
  assert.equal(headerKind('Percentage'), null)
  assert.equal(levelOf('Remembering (Knowledge)'), 'Remembering')
  assert.equal(levelOf('Comprehension'), 'Understanding')
  assert.equal(levelOf('DOK 2'), '')
})

test('simple Excel TOS: header found under title rows, bracket code split, count-only row, TOTAL skipped', async () => {
  const { d, built } = await load('tos-simple.xlsx')
  assert.equal(d.headerRow, 3); assert.equal(d.found, true)
  assert.equal(built.rows.length, 3)
  const [a, b, c] = built.rows
  assert.deepEqual([a.name, a.code, a.items, a.level], ['Describes well-defined sets', 'M7NS-Ia-1', '1-5', 'Remembering'])
  assert.deepEqual([b.name, b.code, b.items], ['Solves problems involving sets', 'M7NS-Ib-2', '6-8, 12'])
  assert.equal(b.note, '')
  assert.equal(c.items, '13-15') // no placement: 3 items continue after the highest item so far (12)
  assert.match(c.note, /worked out from the count/)
  assert.equal(built.total, 15)
})

test('count-only row continues after the highest item used', async () => {
  const g = [['Competency', 'No. of items'], ['A', '5'], ['B', '3']]
  const d = detectColumns(g), b = buildTos(g, d)
  assert.deepEqual(b.rows.map((r) => r.items), ['1-5', '6-8']); assert.equal(b.total, 8)
})

test('Bloom level columns', async () => {
  const { d, built } = await load('tos-levels.xlsx')
  assert.equal(d.map.items, 'levels'); assert.equal(d.levelCols.length, 6)
  assert.deepEqual(built.rows.map((r) => [r.name, r.level, r.items]), [
    ['Compares fractions', 'Remembering', '1-3'], ['Compares fractions', 'Understanding', '4-5'], ['Compares fractions', 'Applying', '6'],
    ['Adds fractions', 'Applying', '7-10'], ['Adds fractions', 'Analyzing', '11']])
  assert.equal(built.total, 11)
})

test('pasted text (tab and comma) and bad items', () => {
  const g = gridFromText('Competency\tCode\tItems\nReads maps\tM1\t1-3\nDraws "a, b"\t\t2 to 4, x9')
  const b = buildTos(g, detectColumns(g))
  assert.equal(b.rows[0].items, '1-3')
  assert.equal(b.rows[1].name, 'Draws "a, b"'.replace(/"/g, '"'))
  assert.ok(b.rows[1].problems.length && b.notes.length)
  const g2 = gridFromText('Competency,Items\nA,"1, 2, 3"')
  assert.equal(buildTos(g2, detectColumns(g2)).rows[0].items, '1-3')
})

test('Word test paper: the TOS table is found among 55 tables (real TLE 8 paper)', async () => {
  const { grid, kind, d, built } = await load('tle8-test-paper.docx')
  assert.equal(kind, 'word')
  assert.equal(d.map.name, 0); assert.equal(d.map.count, 2); assert.equal(d.map.items, 7)
  assert.deepEqual(built.rows.map((r) => [r.name, r.items, r.count]), [
    ['Discuss basic fishing bait methods.', '1-10', 10], ['Create a simple hand line following safety precautions.', '11-27', 17],
    ['Familiarize themselves with sections of RA 10654.', '28-43', 16], ['Identify fishing gears used for catching fish.', '44-50', 7]])
  assert.equal(built.total, 50); assert.deepEqual(built.notes, [])
})

test('Word file with no TOS table, and Word/PDF messages', async () => {
  await assert.rejects(() => readTosFile(new Uint8Array([1, 2]).buffer, 'tos.docx'), /Could not read that Word file/)
  await assert.rejects(() => readTosFile(new Uint8Array([1, 2]).buffer, 'tos.doc'), /paste/)
  await assert.rejects(() => readTosFile(new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer, 'tos'), /paste/)
})

test('competencies from rows, and they count on the test', async () => {
  const { built } = await load('tos-simple.xlsx')
  const t = { ...emptyTest('c1', '2026-2027', '1'), parts: [{ ...emptyPart('mc'), count: 15 }], competencies: toCompetencies(built.rows) }
  const m = mergedCompetencies(t)
  assert.equal(m.list.length, 3); assert.equal(m.twice.length, 0)
})

test('resizeParts and the tos answer', () => {
  const parts = [{ ...emptyPart('mc'), count: 10 }, { ...emptyPart('tf'), count: 5 }]
  assert.deepEqual(resizeParts(parts, 20).map((p) => p.count), [10, 10])
  assert.deepEqual(resizeParts(parts, 12).map((p) => p.count), [10, 2])
  assert.deepEqual(resizeParts(parts, 7).map((p) => p.count), [6, 1])
  assert.equal(resizeParts(parts, 1), null); assert.equal(resizeParts(parts, 101), null)
  assert.equal(parts[1].count, 5)
  assert.equal(cleanTest({ ...emptyTest(), tos: 'yes' }).tos, 'yes')
  assert.equal(cleanTest({ ...emptyTest(), tos: 'maybe' }).tos, '')
  assert.equal(cleanTest({ ...emptyTest() }).tos, '')
})

test('template and export read back; export has a TOTAL row the reader skips', async () => {
  const tpl = makeTosTemplate()
  const sh = await readXlsx(tpl)
  const grid = sh[0].rows
  const b = buildTos(grid, detectColumns(grid))
  assert.equal(b.rows.length, 2); assert.equal(b.rows[1].items, '6-10, 15')
  const { built } = await load('tos-simple.xlsx')
  const t = { ...emptyTest('c1', '2026-2027', '2'), title: 'Quiz 1 & 2', subject: 'Math', parts: [{ ...emptyPart('mc'), count: 15 }], competencies: toCompetencies(built.rows) }
  const out = await readXlsx(makeTosExport(t, { classLabel: 'Grade 7 - Rizal', schoolYear: '2026-2027' }))
  const g = out[0].rows
  assert.match(g[1][0], /Quiz 1 & 2 \| Math \| Grade 7 - Rizal \| Term 2/)
  const b2 = buildTos(g, detectColumns(g))
  assert.equal(b2.rows.length, 3)
  assert.deepEqual(b2.rows.map((r) => r.items), built.rows.map((r) => r.items))
  assert.equal(g.at(-1)[0], 'TOTAL')
})

import { readTestPaper, makeTestPaperDocx } from '../src/lib/paper.js'
test('test paper: your real TLE 8 paper gives parts, key, title, term and TOS table', async () => {
  const p = await readTestPaper(new Uint8Array(fx('tle8-test-paper.docx')))
  assert.deepEqual([p.title, p.subject, p.term, p.schoolYear], ['Term 2 Examination', 'Technology and Livelihood Education 8', '2', '2026-2027'])
  assert.equal(p.parts.length, 1); assert.deepEqual([p.parts[0].type, p.parts[0].count, p.parts[0].choices], ['mc', 50, 4])
  assert.equal(p.key.join(''), 'ADDBDCBDDBBCAADADDBADDCAAABDCACBCBBCDCCCDCDBBCACDB')
  assert.equal(p.key.filter((a) => a === 'A').length, 10) // the paper says: A = 10, B = 12, C = 13, D = 15
  assert.equal(p.tosGrid.length, 6); assert.deepEqual(p.notes, [])
})

test('test paper template: written from a test, read back (parts, key, TOS)', async () => {
  const t = { ...emptyTest('c', '2026-2027', '3'), title: 'Quiz 1', subject: 'Math', parts: [{ ...emptyPart('mc'), count: 4, choices: 3 }, { ...emptyPart('tf'), count: 2 }],
    key: ['A', 'B', 'C', 'A', 'T', 'F'], competencies: [{ id: 'x', name: 'Adds', code: '', level: '', items: '1-3' }, { id: 'y', name: 'Subtracts', code: '', level: '', items: '4-6' }] }
  const bytes = makeTestPaperDocx(t, { schoolYear: '2026-2027' })
  const p = await readTestPaper(bytes)
  assert.deepEqual(p.parts.map((x) => [x.type, x.count]), [['mc', 4], ['tf', 2]]); assert.equal(p.parts[0].choices, 3)
  assert.equal(p.key.join(''), 'ABCATF'); assert.equal(p.term, '3'); assert.equal(p.subject, 'Math')
  const b = buildTos(p.tosGrid, detectColumns(p.tosGrid))
  assert.deepEqual(b.rows.map((r) => [r.name, r.items]), [['Adds', '1-3'], ['Subtracts', '4-6']])
  await assert.rejects(() => readTestPaper(new Uint8Array([1, 2, 3])))
})

test('test paper: Mathematics 9 paper (empty paragraphs between tables) gives the 10 competencies', async () => {
  const p = await readTestPaper(new Uint8Array(fx('math9-test-paper.docx')))
  assert.equal(p.subject, 'Mathematics 9'); assert.equal(p.parts.length, 1); assert.equal(p.parts[0].count, 50)
  assert.equal(p.key.filter(Boolean).length, 50); assert.equal(p.key.filter((a) => a === 'C').length, 16) // paper: A = 11, B = 10, C = 16, D = 13
  const b = buildTos(p.tosGrid, detectColumns(p.tosGrid))
  assert.equal(b.rows.length, 10); assert.equal(b.total, 50); assert.deepEqual(b.notes, [])
  assert.equal(b.rows[0].items, '1-4'); assert.equal(b.rows[9].items, '45-50')
  assert.equal(b.rows[0].name, 'Solve quadratic equations by: a. extracting square roots b. factoring c. using the quadratic formula')
})
