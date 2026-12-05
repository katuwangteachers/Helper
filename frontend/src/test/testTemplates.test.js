import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTest, emptyPart, totalItems, setItemMap } from '../lib/tests.js'
import { makeTemplate, putTemplate, hasTemplate, cleanTemplates, testFromTemplate, templateStats, MAX_TEMPLATES } from '../lib/testTemplates.js'

const sample = () => {
  const t = emptyTest('c1', '2026-2027', '2')
  t.title = '  Term 2   Exam '; t.subject = 'Mathematics 9'
  t.parts = [{ ...emptyPart('mc'), count: 4 }, { ...emptyPart('tf'), count: 2 }]
  t.key = ['A', 'B', 'C', 'D', 'T', 'F']; t.special = { 2: 'bonus' }
  t.tos = 'yes'; t.sets = 3
  t.competencies = [{ id: 'x', name: 'Adds', code: 'M1', level: '', items: '1-4' }]
  return t
}

test('a template keeps the shape but not the class, term, year or id', () => {
  const tpl = makeTemplate(sample(), '  Term exam ')
  assert.equal(tpl.name, 'Term exam'); assert.equal(tpl.title, 'Term 2 Exam')
  assert.equal(totalItems(tpl), 6); assert.equal(tpl.sets, 3); assert.equal(tpl.tos, 'yes')
  assert.equal(tpl.classId, undefined); assert.equal(tpl.term, undefined); assert.equal(tpl.schoolYear, undefined)
  assert.equal(tpl.key, undefined) // the key only goes in when asked
  assert.equal(templateStats(tpl).competencies, 1)
})

test('the key goes in when asked, and comes back on the new test', () => {
  const tpl = makeTemplate(sample(), 'With key', { withKey: true })
  assert.deepEqual(tpl.key, ['A', 'B', 'C', 'D', 'T', 'F']); assert.deepEqual(tpl.special, { 2: 'bonus' })
  const t = testFromTemplate(tpl, 'c9', '2027-2028', '3')
  assert.deepEqual(t.key, tpl.key); assert.deepEqual(t.special, { 2: 'bonus' })
  assert.equal(t.classId, 'c9'); assert.equal(t.schoolYear, '2027-2028'); assert.equal(t.term, '3'); assert.equal(t.id, '')
})

test('a new test from a template has its own ids and a fresh shuffle for the other sets', () => {
  const tpl = makeTemplate(sample(), 'Shapes')
  const a = testFromTemplate(tpl, 'c1', 'y', '1'), b = testFromTemplate(tpl, 'c1', 'y', '1')
  assert.notEqual(a.parts[0].id, tpl.parts[0].id); assert.notEqual(a.parts[0].id, b.parts[0].id)
  assert.notEqual(a.competencies[0].id, 'x')
  assert.equal(a.key.length, 6); assert.ok(a.key.every((k) => k === ''))
  assert.ok(setItemMap(a, 'B').ready); assert.ok(setItemMap(a, 'C').ready)
  assert.deepEqual(testFromTemplate(makeTemplate({ ...sample(), sets: 1 }, 'One'), 'c', 'y', '1').setOrders, {})
})

test('same name replaces, a new name goes first, the list is capped', () => {
  const one = makeTemplate(sample(), 'Quiz'), two = makeTemplate({ ...sample(), title: 'Other' }, 'quiz')
  let list = putTemplate([], one)
  list = putTemplate(list, makeTemplate(sample(), 'Exam'))
  assert.deepEqual(list.map((x) => x.name), ['Exam', 'Quiz'])
  list = putTemplate(list, two)
  assert.equal(list.length, 2); assert.equal(list.find((x) => x.name === 'quiz').title, 'Other'); assert.equal(list.find((x) => x.name === 'quiz').id, one.id)
  assert.ok(hasTemplate(list, ' QUIZ '))
  const full = Array.from({ length: MAX_TEMPLATES }, (_, i) => makeTemplate(sample(), `T${i}`))
  assert.equal(putTemplate(full, makeTemplate(sample(), 'One more')), null)
})

test('cleanTemplates drops rubbish and keeps good rows', () => {
  assert.deepEqual(cleanTemplates(null), []); assert.deepEqual(cleanTemplates('x'), [])
  const good = makeTemplate(sample(), 'Good')
  const out = cleanTemplates([good, { name: '', parts: good.parts }, { name: 'No parts', parts: [] }, { name: 'good', parts: good.parts }, null])
  assert.deepEqual(out.map((x) => x.name), ['Good'])
  assert.equal(makeTemplate(sample(), '   '), null)
})

test('an imported answer sheet is kept in the template and comes back on a new test', async () => {
  const { makeTemplate, testFromTemplate, cleanTemplates, templateStats } = await import('../lib/testTemplates.js')
  const { emptyTest } = await import('../lib/tests.js')
  const { partsSig } = await import('../lib/importSheet.js')
  const t = emptyTest('c1', '2026-2027', '1'); t.parts[0].count = 50
  t.customSheet = { v: 1, kind: 'lattice', paper: 'a4', name: 'x', bubbles: [{ n: 1, tag: 'A', x: 1, y: 1, r: 2 }], anchors: [], image: 'data:image/png;base64,AAAA', pages: 1, sig: partsSig(t) }
  const tpl = makeTemplate(t, 'Grade 1')
  assert.equal(templateStats(tpl).hasSheet, true)
  assert.equal(cleanTemplates([tpl])[0].customSheet.image, t.customSheet.image)
  const nt = testFromTemplate(tpl, 'c2', '2026-2027', '2')
  assert.equal(nt.customSheet.image, t.customSheet.image)
  assert.equal(nt.customSheet.sig, partsSig(nt)) // not stale
  assert.equal(testFromTemplate(makeTemplate(emptyTest('c1', 'y', '1'), 'Plain')).customSheet, undefined)
})
