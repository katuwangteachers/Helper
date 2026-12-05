import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { docXlsx, itemAnalysisDoc, mpsDoc, competencyDoc } from '../lib/reportDoc.js'
import { readXlsx } from '../lib/xlsx.js'
import { analyseItems } from '../lib/itemAnalysis.js'
import { analyseCompetencies } from '../lib/competency.js'
import { collectPapers, groupPapers } from '../lib/mps.js'
import { emptyTest } from '../lib/tests.js'

const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'; t.title = 'Quiz 1 & <more>'; t.subject = 'Math'
t.parts = [{ id: 'p', type: 'mc', count: 4, points: 1, choices: 4, tagStyle: 'letters' }]
t.key = ['A', 'B', 'C', 'D']; t.competencies = [{ id: 'a', name: 'Adds', code: 'M1', level: '', items: '1-2' }, { id: 'b', name: 'Subtracts', code: 'M2', level: '', items: '3-4' }]
const answers = (s) => Object.fromEntries([...s].map((ch, i) => [i + 1, { a: ch, st: 'ok', ok: ch === 'ABCD'[i] }]))
const recs = ['ABCD', 'ABCA', 'ABAA', 'ACAA', 'DBAA', 'AAAA', 'ABCD', 'AAAA'].map((s, i) => ({ id: `r${i}`, testId: 't1', learnerId: `l${i}`, score: [...s].filter((c, j) => c === 'ABCD'[j]).length, total: 4, answers: answers(s) }))
const cls = { id: 'c1', grade: '8', section: 'Molave' }
const learners = recs.map((r, i) => ({ id: `l${i}`, classId: 'c1', lastName: `L${i}`, firstName: 'X', middleName: '' }))

test('item analysis, MPS and competency documents have tables with numbers', () => {
  const ia = itemAnalysisDoc({ res: analyseItems(t, recs), test: t, cls })
  assert.equal(ia.landscape, true); assert.equal(ia.sections[0].rows.length, 4); assert.equal(typeof ia.sections[0].rows[0][2], 'number')
  const groups = groupPapers(collectPapers({ tests: [t], classes: [cls], scores: recs, learners }).papers, 'test', 75)
  const m = mpsDoc({ groups, sel: groups[0], byLabel: 'Test', term: 'all', pass: 75, year: '2026-2027' })
  assert.equal(m.sections.length, 3); assert.equal(m.sections[2].rows.length, 10); assert.equal(m.lines[0], 'S.Y. 2026-2027 · All terms')
  const c = competencyDoc({ res: analyseCompetencies({ tests: [t], recordsByTest: new Map([['t1', recs]]), learners }), cls, term: 'all', test: null, mastery: 75, year: '2026-2027' })
  assert.equal(c.sections[0].rows.length, 2); assert.ok(c.sections.length >= 1)
})
test('xlsx reads back: title, header, numbers kept, special characters safe', async () => {
  const doc = { title: 'ITEM ANALYSIS', lines: [t.title], sections: [{ heading: 'Table', head: ['Item', 'p'], rows: [[1, 0.5], [2, null], ['a & b <c>', 'x']], note: 'note' }] }
  const bytes = docXlsx(doc)
  writeFileSync('/tmp/report-test.xlsx', bytes)
  const [sheet] = await readXlsx(bytes.buffer ? bytes : new Uint8Array(bytes))
  const rows = sheet.rows.map((r) => r.map((x) => String(x ?? '')))
  assert.equal(rows[0][0], 'ITEM ANALYSIS'); assert.equal(rows[1][0], 'Quiz 1 & <more>')
  const head = rows.findIndex((r) => r[0] === 'Item'); assert.equal(rows[head][1], 'p')
  assert.deepEqual(rows[head + 1].slice(0, 2), ['1', '0.5']); assert.equal(rows[head + 3][0], 'a & b <c>')
})
