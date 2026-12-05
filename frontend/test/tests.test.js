import test from 'node:test'
import assert from 'node:assert/strict'
import { poolSizeOf, emptyTest, emptyPart, cleanTest, totalItems, totalPoints, partRanges, bubblesOf, testError, MAX_ITEMS } from '../src/lib/tests.js'

test('new test: one multiple-choice part, 10 items, A-D', () => {
  const t = emptyTest('c1', '2026-2027', '2')
  assert.equal(t.term, '2'); assert.equal(t.parts.length, 1)
  assert.equal(totalItems(t), 10); assert.deepEqual(bubblesOf(t.parts[0]), ['A', 'B', 'C', 'D'])
})
test('ranges and totals across mixed parts', () => {
  const t = { parts: [{ ...emptyPart('mc'), count: 10, points: 1 }, { ...emptyPart('tf'), count: 5, points: 2 }, { ...emptyPart('pool'), count: 1, points: 1 }] }
  assert.deepEqual(partRanges(t).map((r) => r.text), ['1-10', '11-15', '16'])
  assert.equal(totalItems(t), 16); assert.equal(totalPoints(t), 21)
})
test('bubbles: T/F, A-C, number pool', () => {
  assert.deepEqual(bubblesOf({ type: 'tf' }), ['T', 'F'])
  assert.deepEqual(bubblesOf({ type: 'mc', choices: 3 }), ['A', 'B', 'C'])
  assert.deepEqual(bubblesOf({ type: 'pool', tagStyle: 'numbers', poolSize: 4 }), ['1', '2', '3', '4'])
  assert.equal(bubblesOf({ type: 'pool', tagStyle: 'letters', poolSize: 10 }).at(-1), 'J')
})
test('cleanTest keeps numbers sane and trims', () => {
  const t = cleanTest({ title: '  Quiz   1 ', term: '9', parts: [{ type: 'x', count: '0', points: -3, choices: 9, poolSize: 99 }] })
  assert.equal(t.title, 'Quiz 1'); assert.equal(t.term, '1')
  const p = t.parts[0]
  assert.equal(p.type, 'mc'); assert.equal(p.count, 1); assert.equal(p.points, 1); assert.equal(p.choices, 4); assert.equal(p.poolSize, 10)
})
test('errors in plain words', () => {
  const t = emptyTest('c1', 'y')
  assert.equal(testError(t), '')
  assert.equal(testError({ ...t, classId: '' }), 'Choose a class.')
  assert.equal(testError({ ...t, parts: [] }), 'Add at least one part.')
  assert.match(testError({ ...t, parts: [{ ...emptyPart('mc'), count: MAX_ITEMS + 1 }] }), /up to 100/)
  assert.equal(testError({ ...t, parts: [{ ...emptyPart('pool'), count: 8, poolSize: 5, useOnce: true }] }), '')
  assert.match(testError({ ...t, parts: [{ ...emptyPart('pool'), count: 12, useOnce: true }] }), /Part I.*up to 10 items/)
})

import { remapKey, fitKey, keyStatus, parseKeyString, keyToString } from '../src/lib/tests.js'
const mixed = () => ({
  parts: [{ ...emptyPart('mc'), count: 4, choices: 4 }, { ...emptyPart('tf'), count: 2 }, { ...emptyPart('pool'), count: 2, poolSize: 5, tagStyle: 'numbers' }],
})
test('parse a plain key across mixed parts', () => {
  const r = parseKeyString(mixed(), 'ABCDTF12')
  assert.deepEqual(r.answers, ['A', 'B', 'C', 'D', 'T', 'F', '1', '2']); assert.deepEqual(r.problems, [])
})
test('parse: spaces, words, blanks, bad letters keep the good ones', () => {
  const r = parseKeyString(mixed(), 'a b - d true false 9 2')
  assert.deepEqual(r.answers, ['A', 'B', '', 'D', 'T', 'F', '', '2'])
  assert.equal(r.problems.length, 1); assert.match(r.problems[0], /Item 7: "9"/)
})
test('parse: too many and too few answers say so', () => {
  assert.match(parseKeyString(mixed(), 'ABCDTF12AB').problems[0], /10 answers but the test has 8/)
  assert.match(parseKeyString(mixed(), 'ABC').problems.join(' '), /Only 3 of 8/)
})
test('two-digit number tags need spaces', () => {
  const t = { parts: [{ ...emptyPart('pool'), count: 3, poolSize: 10, tagStyle: 'numbers' }] }
  assert.deepEqual(parseKeyString(t, '10 2 7').answers, ['10', '2', '7'])
  const bad = parseKeyString(t, '1027')
  assert.deepEqual(bad.answers, ['', '', '']); assert.match(bad.problems[0], /Item 1: "1027"/)
})
test('fitKey drops answers that are no longer one of the bubbles', () => {
  const t = { ...mixed(), key: ['A', 'B', 'C', 'D', 'T', 'F', '1', '2'], special: { 2: 'bonus', 9: 'void', 3: 'x' } }
  assert.deepEqual(fitKey(t).special, { 2: 'bonus' })
  const two = { ...t, parts: [{ ...t.parts[0], choices: 2 }, t.parts[1], t.parts[2]] }
  assert.deepEqual(fitKey(two).key.slice(0, 4), ['A', 'B', '', ''])
})
test('remapKey keeps answers with their own part', () => {
  const t = { ...mixed(), key: ['A', 'B', 'C', 'D', 'T', 'F', '1', '2'], special: { 5: 'bonus' } }
  const shrunk = { ...t, parts: [{ ...t.parts[0], count: 2 }, t.parts[1], t.parts[2]] }
  const r = remapKey(t, shrunk)
  assert.deepEqual(r.key, ['A', 'B', 'T', 'F', '1', '2']); assert.deepEqual(r.special, { 3: 'bonus' })
  const grown = { ...t, parts: [{ ...t.parts[0], count: 6 }, t.parts[1], t.parts[2]] }
  assert.deepEqual(remapKey(t, grown).key, ['A', 'B', 'C', 'D', '', '', 'T', 'F', '1', '2'])
  const moved = { ...t, parts: [t.parts[1], t.parts[0], t.parts[2]] }
  assert.deepEqual(remapKey(t, moved).key, ['T', 'F', 'A', 'B', 'C', 'D', '1', '2'])
  const removed = { ...t, parts: [t.parts[0], t.parts[2]] }
  assert.deepEqual(remapKey(t, removed).key, ['A', 'B', 'C', 'D', '1', '2'])
})
test('status and points with bonus and void', () => {
  const t = { ...mixed(), key: ['A', '', '', '', 'T', '', '', ''], special: { 2: 'bonus', 3: 'void' } }
  assert.deepEqual(keyStatus(t), { set: 2, needed: 6 })
  assert.equal(totalPoints(t), 7) // 8 items, 1 point each, one void
})
test('keyToString round trip', () => {
  const t = { ...mixed(), key: ['A', 'B', '', 'D', 'T', 'F', '1', '2'] }
  assert.equal(keyToString(t), 'AB-DTF12')
  assert.deepEqual(parseKeyString(t, keyToString(t)).answers, t.key)
})

import { parseItemRanges, itemsToText, splitCode, cleanCompetencies, mergedCompetencies, competencyCoverage } from '../src/lib/tests.js'
import { mergeIntoBank } from '../src/lib/testStore.js'
test('item ranges: forms, order, and problems', () => {
  assert.deepEqual(parseItemRanges('1-5, 8', 10).items, [1, 2, 3, 4, 5, 8])
  assert.deepEqual(parseItemRanges('3 to 4; 9–10 1', 10).items, [1, 3, 4, 9, 10])
  assert.deepEqual(parseItemRanges('5-3', 10).items, [3, 4, 5])
  const bad = parseItemRanges('2, x, 0, 11', 10)
  assert.deepEqual(bad.items, [2]); assert.equal(bad.problems.length, 3)
  assert.deepEqual(parseItemRanges('', 10), { items: [], problems: [] })
})
test('items to text', () => {
  assert.equal(itemsToText([8, 1, 2, 3, 4, 5, 5]), '1-5, 8')
  assert.equal(itemsToText([2, 3]), '2-3'); assert.equal(itemsToText([]), '')
})
test('code in brackets is split out, but not into a filled code box or a plain note', () => {
  assert.deepEqual(splitCode({ name: 'Solves problems [M7NS-Ia-1]', code: '' }), { name: 'Solves problems', code: 'M7NS-Ia-1' })
  assert.deepEqual(splitCode({ name: 'Adds (like fractions)', code: '' }), { name: 'Adds (like fractions)', code: '' })
  assert.equal(splitCode({ name: 'A [X1]', code: 'Y2' }).code, 'Y2')
})
test('merge rows with the same code or the same name', () => {
  const t = { parts: [{ ...emptyPart('mc'), count: 10 }], competencies: [
    { name: 'Adds fractions [M1]', items: '1-2' }, { name: 'Adding fractions', code: 'm1', items: '3' },
    { name: 'Reads maps', items: '4' }, { name: 'reads MAPS', items: '5, 5' }, { name: '', code: '', items: '' },
  ] }
  const { list, twice } = mergedCompetencies(t)
  assert.equal(list.length, 2); assert.deepEqual(list[0].items, [1, 2, 3]); assert.deepEqual(list[1].items, [4, 5]); assert.deepEqual(twice, [])
  assert.deepEqual(competencyCoverage(t), { competencies: 2, tagged: 5, untagged: 5, twice: [] })
})
test('an item in two competencies is reported; empty rows dropped on clean', () => {
  const t = { parts: [{ ...emptyPart('mc'), count: 4 }], competencies: [{ name: 'A', items: '1-3' }, { name: 'B', items: '3-4' }] }
  assert.deepEqual(competencyCoverage(t).twice, [3])
  assert.equal(cleanCompetencies([{ name: ' ', items: '' }, { name: 'X' }]).length, 1)
  assert.equal(cleanTest({ parts: [], competencies: [{ name: 'X [C1]', items: '1' }] }).competencies[0].code, 'C1')
})
test('bank adds new names, no duplicates', () => {
  let b = mergeIntoBank([], [{ name: 'Adds fractions', code: 'M1' }, { name: 'Reads maps', code: '' }, { name: '', code: 'Z' }])
  assert.equal(b.length, 2)
  b = mergeIntoBank(b, [{ name: 'Adds fractions (again)', code: 'm1' }, { name: 'reads maps', code: '' }])
  assert.equal(b.length, 2)
})

test('use each word once: the pool is as big as the items', () => {
  const p = { ...emptyPart('pool'), count: 7, poolSize: 3, useOnce: true }
  assert.equal(poolSizeOf(p), 7); assert.equal(bubblesOf(p).length, 7)
  assert.equal(poolSizeOf({ ...p, useOnce: false }), 3)
  assert.equal(poolSizeOf({ ...p, count: 25 }), 10)
  const c = cleanTest({ parts: [p] }).parts[0]
  assert.equal(c.poolSize, 7)
  assert.equal(cleanTest({ parts: [{ ...p, count: 1 }] }).parts[0].poolSize, 2)
})
