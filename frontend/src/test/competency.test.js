import test from 'node:test'
import assert from 'node:assert/strict'
import { analyseCompetencies, competencyCsv, interventionCsv } from '../lib/competency.js'
import { emptyTest } from '../lib/tests.js'

const mk = (id, comps, extra = {}) => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = id
  t.parts = [{ id: 'p', type: 'mc', count: 6, points: 1, choices: 4, tagStyle: 'letters' }]
  t.key = ['A', 'A', 'A', 'A', 'A', 'A']; t.special = extra.special || {}; t.competencies = comps
  return t
}
// answers string like 'AAAB..' (x = blank, * = double)
const rec = (testId, learnerId, str) => ({ id: `sc_${testId}_${learnerId}`, testId, learnerId, score: 1, total: 6, answers: Object.fromEntries([...str].map((ch, i) => [i + 1, { a: ch === 'x' ? '' : ch === '*' ? 'AB' : ch, st: ch === 'x' ? 'blank' : ch === '*' ? 'double' : 'ok', ok: ch === 'A' }])) })
const comps = [{ id: 'a', name: 'Adds', code: 'M1', level: '', items: '1-3' }, { id: 'b', name: 'Subtracts', code: 'M2', level: '', items: '4-5' }]
const learners = [{ id: 'l1', lastName: 'Cruz', firstName: 'Juan', middleName: '' }, { id: 'l2', lastName: 'Reyes', firstName: 'Ana', middleName: '' }]

test('percent correct per competency, least mastered first, untagged row', () => {
  const t = mk('t1', comps)
  const recs = [rec('t1', 'l1', 'AAAAAA'), rec('t1', 'l2', 'AAABBx')]
  const r = analyseCompetencies({ tests: [t], recordsByTest: new Map([['t1', recs]]), learners })
  assert.equal(r.papers, 2); assert.deepEqual(r.rows.map((x) => [x.name, x.pct]), [['Subtracts', 50], ['Adds', 100]])
  assert.equal(r.rows[0].first, true); assert.equal(r.rows[1].mastered, true)
  assert.equal(r.untagged.items, 1); assert.equal(r.untagged.pct, 50) // item 6: l1 right, l2 blank
})
test('blank and double are wrong; void, bonus and no-key items are not counted', () => {
  const t = mk('t1', comps, { special: { 1: 'void', 2: 'bonus' } }); t.key[2] = ''
  const r = analyseCompetencies({ tests: [t], recordsByTest: new Map([['t1', [rec('t1', 'l1', '**AAAA')]]]), learners })
  assert.equal(r.rows.find((x) => x.name === 'Adds'), undefined) // items 1 void, 2 bonus, 3 no key: nothing left
  assert.equal(r.rows[0].name, 'Subtracts'); assert.equal(r.rows[0].items, 2)
})
test('learners below mastery and the intervention list', () => {
  const t = mk('t1', comps)
  const r = analyseCompetencies({ tests: [t], recordsByTest: new Map([['t1', [rec('t1', 'l1', 'AAAAAA'), rec('t1', 'l2', 'BBBBBB')]]]), learners, mastery: 75 })
  assert.deepEqual(r.rows[0].below.map((b) => b.learnerId), ['l2'])
  assert.equal(r.intervention.length, 1); assert.equal(r.intervention[0].count, 2); assert.match(r.intervention[0].name, /Reyes|REYES/i)
  assert.equal(analyseCompetencies({ tests: [t], recordsByTest: new Map([['t1', [rec('t1', 'l1', 'AAAAAA')]]]), learners, mastery: 75 }).intervention.length, 0)
})
test('same competency code across tests is pooled; typed scores and no tags are reported', () => {
  const t1 = mk('t1', comps), t2 = mk('t2', [{ id: 'z', name: 'Adding numbers', code: 'M1', level: '', items: '1-2' }])
  const t3 = mk('t3', [])
  const recsBy = new Map([['t1', [rec('t1', 'l1', 'AAAAAA')]], ['t2', [rec('t2', 'l1', 'BBAAAA'), { id: 'x', testId: 't2', learnerId: 'l2', score: 5, total: 6, manual: true, answers: {} }]], ['t3', [rec('t3', 'l1', 'AAAAAA')]]])
  const r = analyseCompetencies({ tests: [t1, t2, t3], recordsByTest: recsBy, learners })
  const m1 = r.rows.find((x) => x.code === 'M1')
  assert.equal(m1.tests, 2); assert.equal(m1.attempts, 5); assert.equal(m1.pct, 60)
  assert.equal(r.skipped.typed, 1); assert.equal(r.testsNoTags, 1)
})
test('CSV text', () => {
  const t = mk('t1', comps)
  const r = analyseCompetencies({ tests: [t], recordsByTest: new Map([['t1', [rec('t1', 'l1', 'AAABBB')]]]), learners })
  assert.ok(competencyCsv(r).startsWith('\uFEFF"Competency","Code"')); assert.match(competencyCsv(r), /"Reteach first"/)
  assert.match(interventionCsv(r), /"Learner"/)
})
