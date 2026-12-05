// Consolidator: report settings (subject order, hidden subjects, grade range, component subjects like MAPEH / TLE).
import test from 'node:test'
import assert from 'node:assert/strict'
import { matrix } from '../lib/consolidateMatrix.js'
import { cleanSettings, gradeIn, orderNames, presetParts, PRESETS } from '../lib/consolidateSettings.js'

const per = { n: '2', w: 'Quarter', x: 'SECOND QUARTER' }
const rep = (sec, subj, n, tot, hps = 50) => ({ sec, subj, ip: '', per, n, tot, hps, hso: hps - 5, lso: 4, grade: sec.split(' ')[0] })
const reports = [
  rep('7 - A', 'ENGLISH', 20, 600), rep('8 - A', 'ENGLISH', 20, 700), rep('9 - A', 'ENGLISH', 20, 800), rep('10 - A', 'ENGLISH', 20, 900),
  rep('7 - A', 'MUSIC AND ARTS', 20, 400), rep('7 - A', 'PHYSICAL EDUCATION AND HEALTH', 20, 800), // mean 20 -> 40, mean 40 -> 80
  rep('7 - A', 'AGRICULTURAL AND FISHERY ARTS', 20, 500),
]

test('cleanSettings: tidy input, swapped grade range, groups without parts dropped', () => {
  const s = cleanSettings({ order: ['A', 'A', ' '], gradeMin: '10', gradeMax: '7', groups: [{ name: 'X', parts: [] }, { name: 'MAPEH', parts: ['M'] }], hidden: 'no' })
  assert.deepEqual([s.order, s.gradeMin, s.gradeMax, s.hidden, s.groups.length], [['A'], '7', '10', [], 1])
  assert.deepEqual(cleanSettings(null), { order: [], hidden: [], gradeMin: '', gradeMax: '', groups: [] })
})
test('gradeIn and orderNames', () => {
  const s = { gradeMin: '8', gradeMax: '9' }
  assert.deepEqual(['7', '8', '9', '10'].map((g) => gradeIn(g, s)), [false, true, true, false])
  assert.equal(gradeIn('7', { gradeMin: '', gradeMax: '' }), true)
  assert.deepEqual(orderNames(['C', 'A', 'B'], ['b', 'c']), ['B', 'C', 'A'])
})
test('matrix keeps its old behaviour without settings, and honours range, order and hidden subjects with them', () => {
  assert.deepEqual(matrix(reports).rows.map((r) => r.subj), ['AGRICULTURAL AND FISHERY ARTS', 'ENGLISH', 'MUSIC AND ARTS', 'PHYSICAL EDUCATION AND HEALTH'])
  const m = matrix(reports, { settings: { gradeMin: '7', gradeMax: '9', order: ['MUSIC AND ARTS', 'ENGLISH'], hidden: ['AGRICULTURAL AND FISHERY ARTS'] } })
  assert.deepEqual(m.grades, ['7', '8', '9'])
  assert.deepEqual(m.rows.map((r) => r.subj), ['MUSIC AND ARTS', 'ENGLISH', 'PHYSICAL EDUCATION AND HEALTH'])
})
test('a component subject averages its parts and replaces them unless they are kept', () => {
  const groups = [{ id: 'g1', name: 'MAPEH', parts: ['MUSIC AND ARTS', 'PHYSICAL EDUCATION AND HEALTH'], keep: false }]
  const m = matrix(reports, { settings: { groups } })
  const row = m.rows.find((r) => r.subj === 'MAPEH')
  assert.deepEqual([row.cells['7'].mps, row.cells['7'].cases, row.cells['7'].hps, row.cells['7'].hso], [60, 20, 50, null])
  assert.equal(row.avg.mps, 60)
  assert.deepEqual(m.rows.map((r) => r.subj), ['AGRICULTURAL AND FISHERY ARTS', 'ENGLISH', 'MAPEH'])
  const kept = matrix(reports, { settings: { groups: [{ ...groups[0], keep: true }] } })
  assert.equal(kept.rows.length, 5)
})
test('presets find their parts among the imported subjects', () => {
  const names = ['MUSIC AND ARTS', 'PHYSICAL EDUCATION AND HEALTH', 'AGRICULTURAL AND FISHERY ARTS', 'INDUSTRIAL ARTS', 'HOME ECONOMICS', 'INFORMATION AND COMMUNICATIONS TECHNOLOGY', 'ENTREPRENEURSHIP', 'ENGLISH', 'ARALING PANLIPUNAN']
  const by = Object.fromEntries(PRESETS.map((p) => [p.id, presetParts(p, names)]))
  assert.deepEqual(by.mapeh, names.slice(0, 2))
  assert.deepEqual(by.tle, names.slice(2, 6))
  assert.deepEqual(by.epp, names.slice(2, 7))
})
test('the saved setting never outgrows the server limit of 10,000 characters per setting', () => {
  const name = 'N'.repeat(200)
  const big = cleanSettings({ order: Array.from({ length: 99 }, (_, i) => name + i), hidden: Array.from({ length: 99 }, (_, i) => name + i), gradeMin: '7', gradeMax: '10',
    groups: Array.from({ length: 20 }, (_, g) => ({ id: 'g' + g, name, parts: Array.from({ length: 30 }, (_, i) => name + g + i), keep: true })) })
  assert.ok(JSON.stringify(big).length < 10000, String(JSON.stringify(big).length))
})

test('the settings key is one the database accepts (consol_<id>_<n>), so Save works', async () => {
  const { SETTINGS_KEY } = await import('../lib/consolidateSettings.js')
  assert.match(SETTINGS_KEY, /^consol_[a-z0-9]{1,30}_\d{1,3}$/)
})
