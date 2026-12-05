// Consolidator s3: the consolidated report (pure functions) and its page text.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flatten, choices, pool, consolidate, periodKey } from '../lib/consolidate.js'
import { makeT } from '../lib/lang.js'

const rep = (sec, n, tot, hps, extra = {}) => ({ sec, subj: 'MATH', ip: '', per: { n: '2', w: 'Quarter', x: 'SECOND QUARTER' }, n, tot, hps, hso: hps - 2, lso: 3, mps: Math.round((tot / n / hps) * 10000) / 100, ...extra })
const files = [
  { id: 'a', name: 'old.xlsx', at: '2026-11-01T00:00:00Z', reports: [rep('7 - APITONG', 40, 800, 50), rep('8 - NARRA', 30, 900, 50)] },
  { id: 'b', name: 'new.xlsx', at: '2026-11-20T00:00:00Z', reports: [rep('7 - APITONG', 40, 1000, 50), rep('7 - KAMAGONG', 20, 300, 30)] },
]

test('flatten keeps the newest import of the same section, subject and period', () => {
  const { reports, dupes } = flatten(files)
  assert.equal(dupes, 1); assert.equal(reports.length, 3)
  assert.equal(reports.find((r) => r.sec === '7 - APITONG').file, 'new.xlsx')
  assert.equal(flatten(files, false).reports.length, 4)
})
test('choices lists periods, subjects and grades', () => {
  const c = choices(flatten(files).reports)
  assert.deepEqual(c.grades, ['7', '8']); assert.deepEqual(c.subjects, ['MATH']); assert.equal(c.periods[0].id, periodKey({ n: '2', w: 'Quarter' }))
})
test('pool: MPS is the mean of every learner percentage, also with different highest possible scores', () => {
  const p = pool([rep('a', 40, 1000, 50), rep('b', 20, 300, 30)]) // 40 learners at 50% + 20 learners at 50%
  assert.equal(p.n, 60); assert.equal(p.mps, 50); assert.equal(p.mixedHps, true); assert.equal(p.hps, null)
  const q = pool([rep('a', 40, 1000, 50), rep('b', 10, 400, 50)])
  assert.equal(q.mps, 56); assert.equal(q.hps, 50); assert.equal(q.mixedHps, false)
})
test('pool: a blank figure is skipped, bands add up, no rows gives no MPS', () => {
  assert.equal(pool([]).mps, null)
  const p = pool([rep('a', 10, 250, 50, { bands: [1, 2, 3, 4, 5, 6, 7] }), rep('b', 10, 250, 50, { bands: [1, 1, 1, 1, 1, 1, 1] })])
  assert.deepEqual(p.bands, [2, 3, 4, 5, 6, 7, 8])
  assert.equal(pool([{ sec: 'x', n: 5, tot: null, hps: 50 }]).mps, null)
})
test('consolidate: grades in order, sections in order, level worked out, filters apply', () => {
  const { reports } = flatten(files)
  const c = consolidate(reports, { period: periodKey({ n: '2', w: 'Quarter' }), subject: 'MATH' })
  assert.deepEqual(c.grades.map((g) => g.grade), ['7', '8']); assert.deepEqual(c.grades[0].rows.map((r) => r.sec), ['7 - APITONG', '7 - KAMAGONG'])
  assert.equal(c.grades[1].rows[0].level, 'Low mastery') // 900 / 30 / 50 = 60%
})
test('consolidate: an unknown subject or period gives nothing; the page has Filipino lines for its text', () => {
  assert.equal(consolidate(flatten(files).reports, { subject: 'ART' }).count, 0)
  const src = readFileSync(new URL('../pages/ConsolidatePage.jsx', import.meta.url), 'utf8'); const t = makeT('fil')
  for (const m of src.matchAll(/tr\('([^']+)'\)/g)) assert.notEqual(t(m[1]), m[1], m[1])
})
test('consolidateDoc: one section per grade with a total row, the file on every row, all-grades line, notes', async () => {
  const { consolidateDoc } = await import('../lib/consolidate.js')
  const { reports } = flatten(files)
  const c = consolidate(reports, { period: periodKey({ n: '2', w: 'Quarter' }), subject: 'MATH' })
  const d = consolidateDoc({ grades: c.grades, subject: 'MATH', periodText: 'Quarter 2', year: '2026-2027', mixedNote: true, dupes: 1, all: c.total })
  assert.equal(d.landscape, true); assert.equal(d.sections.length, 3); assert.equal(d.sections[0].heading, 'Grade 7')
  assert.equal(d.sections[0].rows.length, 3); assert.equal(d.sections[0].rows[0][9], 'new.xlsx'); assert.match(d.sections[0].rows[2][0], /all sections/)
  assert.ok(d.sections[0].rows.every((r) => r.length === d.sections[0].head.length))
  assert.match(d.note, /sent twice/); assert.match(d.lines[0], /MATH · Quarter 2 · S\.Y\. 2026-2027/)
  assert.equal(consolidateDoc({ grades: [c.grades[0]], subject: 'MATH', periodText: '', all: c.total }).sections.length, 1)
})
test('s5: correct responses and competencies are pooled over the sections; the IP filter', async () => {
  const { correctResponses, competencyPool, correctDoc, competencyDoc } = await import('../lib/consolidate.js')
  const a = { ...rep('7 - A', 10, 300, 3), hasE: true, lad: [[3, 4, 6], [2, 6, 8], [1, 0, 10]], lcs: [{ no: 'LC #1', t: 'Solve   problems', i: 2, s: 12 }, { no: 'LC #2', t: 'Graph', i: 1, s: 5 }] }
  const b = { ...rep('7 - B', 20, 600, 3), hasE: true, lad: [[3, 10, 12], [2, 10, 16], [1, 0, 20]], lcs: [{ no: 'LC #1', t: 'solve problems', i: 2, s: 30 }] }
  const none = { ...rep('7 - C', 5, 100, 3), lcs: [] }
  const c = correctResponses([a, b, none])
  assert.deepEqual(c.items.map((x) => [x.k, x.e, x.n, x.pct, x.text]), [[1, 30, 30, 100, 'MASTERED'], [2, 24, 30, 80, 'MASTERED'], [3, 18, 30, 60, 'NEARLY MASTERED']])
  assert.equal(c.used, 2); assert.equal(c.without, 1); assert.deepEqual(c.freq.find((x) => x.s === 3), { s: 3, f: 14 })
  const l = competencyPool([a, b])
  assert.equal(l.length, 2); assert.deepEqual([l[0].s, l[0].n, l[0].pct, l[0].sections], [42, 30, 70, 2]) // 42 / (2 x 30)
  assert.equal(l[1].pct, 50)
  const mix = [{ ...rep('7 - A', 10, 300, 50), ip: '' }, { ...rep('7 - A', 4, 100, 50), ip: 'IP' }]
  assert.equal(consolidate(mix, { ip: 'non' }).count, 1); assert.equal(consolidate(mix, { ip: 'only' }).count, 1); assert.equal(consolidate(mix).count, 2)
  const g = consolidate([a, b], {}).grades
  assert.equal(correctDoc({ grades: g, subject: 'MATH', periodText: 'Quarter 2', year: '2026' }).sections.length, 2)
  assert.equal(competencyDoc({ grades: g, subject: 'MATH', periodText: '', year: '' }).sections[0].rows.length, 2)
})
