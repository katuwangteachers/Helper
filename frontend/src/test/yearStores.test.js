// accounts A8b: the screens keep calling db.js with the old store names; classes, learners, tests, scores and scans now go to the
// current school year's database and are translated both ways. A fake server answers the calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toApiClass, fromApiClass, toApiLearner, fromApiLearner, toApiTest, fromApiTest, toApiScore, fromApiScore, lrnForServer, isYearStore } from '../db/yearMap.js'
import { put, get, getAll, remove, byIndex, clear, setYear, currentYearLabel } from '../db/db.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')

// A tiny fake server: `routes` maps "METHOD /path" to [status, body]; every call is recorded.
function fake(routes, seen = []) {
  const old = globalThis.fetch
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method || 'GET'
    seen.push({ method, url, body: options.body ? JSON.parse(options.body) : undefined })
    const hit = routes[`${method} ${url}`]
    const [status, body] = typeof hit === 'function' ? hit() : hit || [404, { error: 'none' }]
    return { ok: status >= 200 && status < 300, status, statusText: 'x', text: async () => JSON.stringify(body ?? {}), json: async () => body }
  }
  return () => { globalThis.fetch = old }
}

test('which stores live in the year database', () => {
  for (const s of ['classes', 'learners', 'tests', 'scores', 'scans']) assert.equal(isYearStore(s), true)
  for (const s of ['meta', 'profile']) assert.equal(isYearStore(s), false)
})

test('classes: the year label is added, the sample flag comes from the id', () => {
  assert.deepEqual(fromApiClass({ id: 'c1', grade: '7', section: 'Rizal', adviser: 'A', learnerCount: 3 }, '2026-2027'), { id: 'c1', schoolYear: '2026-2027', grade: '7', section: 'Rizal', adviser: 'A' })
  assert.equal(fromApiClass({ id: 'sample_class', grade: '6', section: 'Sample', adviser: '' }, 'x').sample, true)
  assert.deepEqual(toApiClass({ id: 'c1', schoolYear: '2026-2027', grade: 7, section: 'Rizal', adviser: undefined, sample: true }), { id: 'c1', grade: '7', section: 'Rizal', adviser: '' })
})

test('learners: LRN must be 12 digits or it is left empty; sex only M or F', () => {
  assert.equal(lrnForServer('1234-5678-9012'), '123456789012')
  assert.equal(lrnForServer('12345'), '')
  assert.equal(lrnForServer(null), '')
  const body = toApiLearner({ id: 'l1', classId: 'c1', lastName: 'Cruz', firstName: 'Ana', middleName: '', lrn: '123', sex: 'female', sample: true })
  assert.deepEqual(body, { id: 'l1', lastName: 'Cruz', firstName: 'Ana', middleName: '', lrn: '', sex: '', ethnicity: '' })
  assert.equal(fromApiLearner({ id: 'sample_learner_1', classId: 'sample_class', lastName: 'A', firstName: 'B', middleName: '', lrn: '', sex: 'M' }).sample, true)
})

test('tests: the key array and special marks become entries and come back the same', () => {
  const t = { id: 't1', classId: 'c1', schoolYear: '2026-2027', title: 'Q1', subject: 'Math', term: '1', tos: '', sets: 2,
    parts: [{ id: 'p1', type: 'mc', count: 4, points: 1, choices: 4, tagStyle: 'letters', poolSize: 5, useOnce: false }],
    key: ['B', '', 'D', ''], special: { 2: 'bonus', 4: 'void' }, setOrders: { B: { p1: [3, 2, 1, 0] } }, competencies: [{ id: 'k1', name: 'N', code: 'C', level: '', items: '1-2' }] }
  const api = toApiTest(t)
  assert.deepEqual(api.key, [{ item: 1, answer: 'B', special: null }, { item: 2, answer: '', special: 'bonus' }, { item: 3, answer: 'D', special: null }, { item: 4, answer: '', special: 'void' }])
  assert.ok(!('schoolYear' in api) && !('special' in api))
  const back = fromApiTest({ ...api, updated: 'u', parts: t.parts }, '2026-2027')
  assert.deepEqual(back.key, ['B', '', 'D', ''])
  assert.deepEqual(back.special, { 2: 'bonus', 4: 'void' })
  assert.equal(back.schoolYear, '2026-2027')
  assert.equal(back.setOrders.B.p1.length, 4)
})

test('tests: a new test has no id in the body; unset key gives no entries', () => {
  const api = toApiTest({ id: '', classId: 'c1', title: '', subject: '', term: '2', parts: [], key: [], sets: 1 })
  assert.ok(!('id' in api))
  assert.deepEqual(api.key, [])
  assert.equal(api.term, '2')
})

test('scores: only what the server stores is sent; the year label is added when read', () => {
  const rec = { id: 'sc_t1_l1', testId: 't1', learnerId: 'l1', classId: 'c1', schoolYear: 'x', set: 'A', score: 8, total: 10, complete: true, status: 'ok', updated: 'u',
    pages: { 1: { score: 8, total: 10, file: 'a.jpg', at: 'now', look: false } }, answers: { 1: { a: 'B', st: 'ok', ok: true } } }
  const api = toApiScore(rec)
  assert.deepEqual(Object.keys(api).sort(), ['answers', 'complete', 'pages', 'score', 'set', 'status', 'total'])
  assert.equal(fromApiScore({ id: 'a' }, '2026-2027').schoolYear, '2026-2027')
  assert.equal(toApiScore({ ...rec, score: null }).score, null)
})

test('db: classes are created when the edit finds nothing, and go to the current year', async () => {
  setYear({ id: 3, label: '2026-2027' })
  assert.equal(currentYearLabel(), '2026-2027')
  const seen = []
  const done = fake({ 'PUT /api/years/3/classes/c1': [404, { error: 'x' }], 'POST /api/years/3/classes': [201, { id: 'c1' }] }, seen)
  try { await put('classes', { id: 'c1', grade: '7', section: 'Rizal', adviser: '', schoolYear: '2026-2027' }) } finally { done() }
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url}`), ['PUT /api/years/3/classes/c1', 'POST /api/years/3/classes'])
  assert.deepEqual(seen[1].body, { id: 'c1', grade: '7', section: 'Rizal', adviser: '' })
})

test('db: an existing learner is edited once; a new one is added to its class; a create that fails is not hidden', async () => {
  setYear({ id: 3, label: '2026-2027' })
  const l = { id: 'l1', classId: 'c1', lastName: 'Cruz', firstName: 'Ana', middleName: '', lrn: '', sex: 'F' }
  let seen = []
  let done = fake({ 'PUT /api/years/3/learners/l1': [200, {}] }, seen)
  try { await put('learners', l) } finally { done() }
  assert.equal(seen.length, 1)
  seen = []
  done = fake({ 'PUT /api/years/3/learners/l1': [404, {}], 'POST /api/years/3/classes/c1/learners': [201, {}] }, seen)
  try { await put('learners', l) } finally { done() }
  assert.equal(seen[1].url, '/api/years/3/classes/c1/learners')
  done = fake({ 'PUT /api/years/3/learners/l1': [404, {}], 'POST /api/years/3/classes/c1/learners': [404, { error: 'That class does not exist.' }] })
  try { await assert.rejects(put('learners', l), /That class does not exist/) } finally { done() }
})

test('db: tests are listed, then read one by one in the app shape', async () => {
  setYear({ id: 3, label: '2026-2027' })
  const full = { id: 't1', classId: 'c1', title: 'Q', subject: 'S', term: '1', tos: '', sets: 1, updated: 'u', parts: [{ id: 'p', type: 'mc', count: 2, points: 1, choices: 4, tagStyle: 'letters', poolSize: 5, useOnce: false }],
    key: [{ item: 2, answer: 'C', special: null }], setOrders: {}, competencies: [] }
  const done = fake({ 'GET /api/years/3/tests': [200, [{ id: 't1' }]], 'GET /api/years/3/tests/t1': [200, full] })
  try {
    const rows = await getAll('tests')
    assert.equal(rows.length, 1)
    assert.deepEqual(rows[0].key, ['', 'C'])
    assert.equal(rows[0].schoolYear, '2026-2027')
    assert.equal((await get('tests', 't1')).id, 't1')
  } finally { done() }
})

test('db: classes of another year are read from that year; an unknown year gives none; learners, scores by index', async () => {
  setYear({ id: 3, label: '2026-2027' })
  const done = fake({
    'GET /api/years': [200, { years: [{ id: 3, label: '2026-2027' }, { id: 2, label: '2025-2026' }], currentId: 3 }],
    'GET /api/years/2/classes': [200, [{ id: 'old', grade: '8', section: 'B', adviser: '' }]],
    'GET /api/years/3/classes/c1/learners': [200, [{ id: 'l1', classId: 'c1', lastName: 'A', firstName: 'B', middleName: '', lrn: '', sex: '' }]],
    'GET /api/years/3/tests/t1/scores': [200, [{ id: 'sc', testId: 't1', learnerId: 'l1', pages: {}, answers: {} }]],
  })
  try {
    assert.equal((await byIndex('classes', 'byYear', '2025-2026'))[0].schoolYear, '2025-2026')
    assert.deepEqual(await byIndex('classes', 'byYear', '2031-2032'), [])
    assert.equal((await byIndex('learners', 'byClass', 'c1'))[0].id, 'l1')
    assert.equal((await byIndex('scores', 'byTest', 't1'))[0].schoolYear, '2026-2027')
    await assert.rejects(byIndex('scores', 'byNothing', 'x'), TypeError)
  } finally { done() }
})

test('db: a score is saved by test and learner; removing one finds its test and learner first', async () => {
  setYear({ id: 3, label: '2026-2027' })
  const seen = []
  const done = fake({
    'PUT /api/years/3/tests/t1/scores/l1': [200, {}],
    'GET /api/years/3/tests': [200, [{ id: 't1' }]],
    'GET /api/years/3/tests/t1/scores': [200, [{ id: 'sc_t1_l1', testId: 't1', learnerId: 'l1', pages: {}, answers: {} }]],
    'DELETE /api/years/3/tests/t1/scores/l1': [204, undefined],
  }, seen)
  try {
    await put('scores', { id: 'sc_t1_l1', testId: 't1', learnerId: 'l1', set: '', score: 1, total: 2, pages: {}, answers: {} })
    await remove('scores', 'sc_t1_l1')
    await remove('scores', 'nothing-here')
  } finally { done() }
  assert.ok(seen.some((c) => c.method === 'DELETE' && c.url === '/api/years/3/tests/t1/scores/l1'))
  assert.equal(seen.filter((c) => c.method === 'DELETE').length, 1)
})

test('db: removing a class or test sends one delete (the database removes the children)', async () => {
  setYear({ id: 3, label: '2026-2027' })
  const seen = []
  const done = fake({ 'DELETE /api/years/3/classes/c1': [204], 'DELETE /api/years/3/tests/t1': [204] }, seen)
  try { await remove('classes', 'c1'); await remove('tests', 't1') } finally { done() }
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url}`), ['DELETE /api/years/3/classes/c1', 'DELETE /api/years/3/tests/t1'])
})

test('db: clearing scores alone is refused; ids with slashes cannot change the URL', async () => {
  setYear({ id: 3, label: '2026-2027' })
  await assert.rejects(clear('scores'), TypeError)
  const seen = []
  const done = fake({}, seen)
  try { await remove('classes', '../../auth/logout') } finally { done() }
  assert.ok(!seen[0].url.includes('/auth/'), seen[0].url)
})

test('db: the old whole-database snapshot calls are gone (the server makes backups now)', async () => {
  const mod = await import('../db/db.js')
  assert.equal(mod.exportAll, undefined)
  assert.equal(mod.importAll, undefined)
})

test('wiring: App tells db.js the year, gates the screens, and the stores no longer delete children by hand', () => {
  const app = read('App.jsx')
  assert.match(app, /setYear\(currentYear\(state\)\)/)
  assert.match(app, /needsLegacyMove\(report\)/)
  assert.match(app, /<Fragment key=\{cur\.id\}>/)
  assert.match(app, /onOpenYear=/)
  assert.ok(!/byIndex\('scores'|remove\('scores'/.test(read('lib/classStore.js') + read('lib/testStore.js')))
  assert.match(read('components/LegacyMoveDialog.jsx'), /required/)
  for (const f of ['db/yearMap.js', 'db/db.js']) assert.ok(!/console\.|sessionStorage/.test(read(f)), f)
})

test('tests: an imported answer sheet is sent, can be removed with null, and comes back', () => {
  const sheet = { v: 1, kind: 'stamped', paper: 'a4', name: 'Quiz', bubbles: [{ n: 1, c: 0, x: 20, y: 30 }], image: 'data:image/png;base64,AAAA' }
  const base = { id: 't1', classId: 'c1', title: '', subject: '', term: '1', parts: [], key: [], sets: 1 }
  assert.deepEqual(toApiTest({ ...base, customSheet: sheet }).customSheet, sheet)
  assert.equal(toApiTest(base).customSheet, null) // an explicit null tells the server to remove it
  assert.deepEqual(fromApiTest({ ...base, parts: [], key: [], customSheet: sheet }, 'y').customSheet, sheet)
  assert.ok(!('customSheet' in fromApiTest({ ...base, parts: [], key: [] }, 'y')))
})
