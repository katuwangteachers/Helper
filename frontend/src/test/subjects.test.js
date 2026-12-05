import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gradeSubjects, templateGroups, subjectOptions, cleanMine, parseMine, mineFor, SHS, isShs } from '../lib/subjects.js'

test('grades 2 and 3 follow MATATAG', () => {
  assert.deepEqual(gradeSubjects(2), ['English', 'Filipino', 'Mathematics', 'Makabansa', 'GMRC'])
  assert.ok(gradeSubjects('3').includes('Science'))
  assert.ok(!gradeSubjects(2).includes('Science'))
})
test('grades 4 to 10', () => {
  assert.ok(gradeSubjects(4).includes('EPP') && gradeSubjects(5).includes('EPP'))
  assert.ok(gradeSubjects(6).includes('TLE') && !gradeSubjects(6).includes('EPP'))
  for (const g of [7, 8, 9, 10]) { const s = gradeSubjects(g); assert.ok(s.includes('Values Education') && s.includes('TLE') && s.includes('MAPEH')) }
  assert.deepEqual(gradeSubjects('K'), [])
})
test('SHS has the 5 core subjects and 8 clusters, no repeats', () => {
  assert.ok(isShs(11) && isShs('12') && !isShs(10))
  assert.equal(SHS[0].items.length, 6) // Effective Communication and Mabisang Komunikasyon are listed as two titles
  assert.equal(templateGroups(12).length, SHS.length)
  const all = SHS.flatMap((g) => g.items)
  assert.equal(new Set(all).size, all.length)
})
test('cleanMine and parseMine (per grade, old list still read)', () => {
  assert.deepEqual(cleanMine([' Math ', 'math', '', 'Science']), ['Math', 'Science'])
  assert.deepEqual(parseMine('["A","a","B"]'), { '*': ['A', 'B'] })
  assert.deepEqual(parseMine('{"7":["Math","math"],"8":[]}'), { 7: ['Math'] })
  assert.deepEqual(parseMine('nonsense'), {})
  assert.deepEqual(mineFor({ '*': ['A'], 7: ['B'], 8: ['C'] }, 7), ['A', 'B'])
})
test('a class sees only its own grade', () => {
  const o = subjectOptions(9, ['Research I'])
  assert.equal(o[0].label, 'Research I'); assert.equal(o[0].group, 'My subjects')
  assert.deepEqual(o.slice(1).map((x) => x.label), gradeSubjects(9))
  assert.ok(!o.some((x) => x.label === 'Makabansa' || x.label === 'Biology 1' || x.label === 'General Science'))
  assert.equal(subjectOptions(2, []).length, 5)
  assert.equal(subjectOptions('K', []).length, 0)
})
test('SHS class shows only SHS clusters', () => {
  const o = subjectOptions(11, [])
  assert.equal(o[0].group, 'SHS core')
  assert.ok(o.some((x) => x.group === 'SHS TechPro: ICT'))
  assert.ok(!o.some((x) => x.label === 'Makabansa'))
})
test('no class yet lists every grade', () => {
  const o = subjectOptions('', [])
  assert.ok(o.some((x) => x.group === 'Grade 2 subjects') && o.some((x) => x.group === 'SHS core'))
})
test('removing a subject also removes one saved for every grade by the first version', async () => {
  const { removeMine, mineFor } = await import('../lib/subjects.js')
  const map = { '*': ['Mathematics'], 8: ['Science', 'mathematics'] }
  assert.deepEqual(mineFor(removeMine(map, 8, 'Mathematics'), 8), ['Science'])
})
