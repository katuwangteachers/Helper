// accounts A8c (part 1): class records, descriptive records and the "last used" choices live in the current school year's database.
// A fake server answers the calls; the pure diff helpers are tested directly.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { oneCellChange, oneMarkChange, toApiEcr, toApiDesc } from '../lib/ecrDiff.js'
import { cleanRecord, isEmptyRecord } from '../lib/ecr.js'
import { cleanDesc } from '../lib/ecrDesc.js'
import { setYear, getMeta, setMeta, remove, put } from '../db/db.js'
import { listRecords, saveRecord, deleteRecord, listDescs, getDesc, saveDesc, getLast, setLast } from '../lib/ecrStore.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')

function fake(routes, seen = []) {
  const old = globalThis.fetch
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method || 'GET'
    seen.push({ method, url, body: options.body ? JSON.parse(options.body) : undefined })
    const hit = routes[`${method} ${url}`]
    const [status, body] = typeof hit === 'function' ? hit(seen.at(-1)) : hit || [404, { error: 'none' }]
    return { ok: status >= 200 && status < 300, status, statusText: 'x', text: async () => JSON.stringify(body ?? {}), json: async () => body }
  }
  return () => { globalThis.fetch = old }
}
const withStorage = () => {
  const data = new Map()
  globalThis.localStorage = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) }
  return data
}

const rec = (over = {}) => cleanRecord({ preset: 'core', ...over }, { classId: 'c1', subject: 'Math', grade: '7' })
const withScore = (r, learner, key, v) => ({ ...r, terms: { ...r.terms, 1: { ...r.terms[1], scores: { ...r.terms[1].scores, [learner]: { ...(r.terms[1].scores[learner] || {}), [key]: v } } } } })

test('oneCellChange: one typed score, or null', () => {
  const a = rec()
  const b = withScore(a, 'l1', 'ww0', 17.5)
  assert.deepEqual(oneCellChange(a, b), { term: '1', learnerId: 'l1', key: 'ww0', value: 17.5 })
  assert.deepEqual(oneCellChange(b, a), { term: '1', learnerId: 'l1', key: 'ww0', value: null }) // an emptied box
  assert.equal(oneCellChange(a, a), null) // nothing changed
  assert.equal(oneCellChange(a, withScore(withScore(a, 'l1', 'ww0', 1), 'l1', 'ww1', 2)), null) // two scores: save the whole sheet
  assert.equal(oneCellChange(a, { ...b, weights: [30, 40, 30] }), null) // a score and something else
  assert.equal(oneCellChange(null, b), null)
})

test('oneMarkChange: one tapped level, or null', () => {
  const a = cleanDesc({ terms: { 1: { comps: [{ id: 'c1', name: 'Counts' }] } } }, { classId: 'c1', subject: 'Math' })
  const b = { ...a, terms: { ...a.terms, 1: { ...a.terms[1], marks: { l1: { c1: 'B' } } } } }
  assert.deepEqual(oneMarkChange(a, b), { term: '1', learnerId: 'l1', compId: 'c1', level: 'B' })
  assert.deepEqual(oneMarkChange(b, a), { term: '1', learnerId: 'l1', compId: 'c1', level: '' })
  assert.equal(oneMarkChange(a, a), null)
  assert.equal(oneMarkChange(a, { ...b, subject: 'Other' }), null)
})

test('the bodies sent to the server hold only what it reads', () => {
  const e = toApiEcr({ ...rec(), classId: 'c1', id: 'x' })
  assert.deepEqual(Object.keys(e).sort(), ['parts', 'preset', 'split', 'subject', 'terms', 'termsUsed', 'weights'])
  const d = toApiDesc(cleanDesc({}, { classId: 'c1', subject: 'Math' }))
  assert.deepEqual(Object.keys(d).sort(), ['subject', 'terms', 'termsUsed'])
  assert.deepEqual(Object.keys(d.terms['1']).sort(), ['comps', 'marks']) // `next` is not sent
})

test('class record: list, first save is the whole record, a typed score then goes to /cell', async () => {
  setYear({ id: 7, label: '2026-2027' })
  const seen = []
  const server = [{ id: 'ecr_1', classId: 'c1', subject: 'Math', preset: 'core', weights: [20, 50, 30], split: [30, 30, 40], termsUsed: ['1', '2', '3'], parts: [], terms: { 1: { cols: {}, scores: {} }, 2: { cols: {}, scores: {} }, 3: { cols: {}, scores: {} } } }]
  const restore = fake({
    'GET /api/years/7/classes/c1/ecr': [200, server],
    'PUT /api/years/7/classes/c1/ecr/ecr_1': (c) => [200, c.body],
    'PUT /api/years/7/classes/c1/ecr/ecr_1/cell': (c) => [200, c.body],
  }, seen)
  try {
    const list = await listRecords('c1')
    assert.equal(list.length, 1)
    const first = withScore(rec(), 'l1', 'ww0', 10)
    await saveRecord(first) // the screen's shape differs from the server's (padded columns), so the first save is whole
    assert.equal(seen.at(-1).method + ' ' + seen.at(-1).url, 'PUT /api/years/7/classes/c1/ecr/ecr_1')
    assert.equal(seen.at(-1).body.classId, undefined)
    await saveRecord(withScore(first, 'l1', 'ww1', 12.5)) // one score: one row
    assert.deepEqual(seen.at(-1), { method: 'PUT', url: '/api/years/7/classes/c1/ecr/ecr_1/cell', body: { term: '1', learnerId: 'l1', key: 'ww1', value: 12.5 } })
    await saveRecord(withScore(withScore(first, 'l1', 'ww1', 12.5), 'l2', 'ww0', 9)) // a second one, still one
    assert.equal(seen.at(-1).url, '/api/years/7/classes/c1/ecr/ecr_1/cell')
    await saveRecord({ ...withScore(first, 'l1', 'ww1', 12.5), weights: [30, 40, 30] }) // a change to the sheet itself: whole
    assert.equal(seen.at(-1).url, '/api/years/7/classes/c1/ecr/ecr_1')
  } finally { restore() }
})

test('class record: a new subject is created (POST), then edited by the id the server made', async () => {
  setYear({ id: 8, label: '2026-2027' })
  const seen = []
  const restore = fake({
    'GET /api/years/8/classes/c1/ecr': [200, []],
    'POST /api/years/8/classes/c1/ecr': (c) => [201, { ...c.body, id: 'ecr_new' }],
    'PUT /api/years/8/classes/c1/ecr/ecr_new': (c) => [200, c.body],
  }, seen)
  try {
    await saveRecord(rec())
    assert.deepEqual(seen.map((c) => `${c.method} ${c.url}`), ['GET /api/years/8/classes/c1/ecr', 'POST /api/years/8/classes/c1/ecr'])
    await saveRecord({ ...rec(), weights: [30, 40, 30] })
    assert.equal(seen.at(-1).url, '/api/years/8/classes/c1/ecr/ecr_new')
  } finally { restore() }
})

test('class record: a record the server lost is created again; a refusal is shown, not hidden', async () => {
  setYear({ id: 9, label: '2026-2027' })
  const seen = []
  const restore = fake({
    'GET /api/years/9/classes/c1/ecr': [200, [{ id: 'ecr_9', classId: 'c1', subject: 'Math', preset: 'core', weights: [20, 50, 30], split: [30, 30, 40], termsUsed: ['1'], parts: [], terms: {} }]],
    'PUT /api/years/9/classes/c1/ecr/ecr_9': [404, { error: 'gone' }],
    'POST /api/years/9/classes/c1/ecr': [409, { error: 'A score belongs to a learner who is not in this class.' }],
  }, seen)
  try {
    await assert.rejects(() => saveRecord(rec()), /not in this class/)
    assert.deepEqual(seen.map((c) => c.method), ['GET', 'PUT', 'POST'])
  } finally { restore() }
})

test('class record: an empty record is found and deleted by its server id; a record with data or parts is not empty', async () => {
  setYear({ id: 13, label: '2026-2027' })
  const seen = []
  const restore = fake({
    'GET /api/years/13/classes/c1/ecr': [200, [{ id: 'ecr_e', classId: 'c1', subject: 'Mathematics', preset: 'core', weights: [20, 50, 30], split: [30, 30, 40], termsUsed: ['1', '2', '3'], parts: [], terms: {} }]],
    'DELETE /api/years/13/classes/c1/ecr/ecr_e': [204, null],
  }, seen)
  try {
    const [row] = await listRecords('c1')
    assert.equal(isEmptyRecord(row), true)
    assert.equal(isEmptyRecord(cleanRecord(row, { classId: 'c1', subject: 'Mathematics', grade: '9' })), true)
    await deleteRecord('c1', 'Mathematics')
    assert.equal(seen.at(-1).method + ' ' + seen.at(-1).url, 'DELETE /api/years/13/classes/c1/ecr/ecr_e')
  } finally { restore() }
  const r = rec()
  assert.equal(isEmptyRecord(withScore(r, 'l1', 'ww0', 5)), false)
  assert.equal(isEmptyRecord(withScore(r, 'l1', 'ww0', '')), true)
  assert.equal(isEmptyRecord({ ...r, remarks: { l1: 'Transferred' } }), false)
  assert.equal(isEmptyRecord({ ...r, parts: ['Music and Arts', 'PE and Health'] }), false)
  const cols = { ...r, terms: { ...r.terms, 2: { ...r.terms[2], cols: { ...r.terms[2].cols, ww: r.terms[2].cols.ww.map((c, i) => (i === 0 ? { ...c, hps: '20' } : c)) } } } }
  assert.equal(isEmptyRecord(cols), false)
})

test('descriptive record: found by subject, one tap goes to /mark', async () => {
  setYear({ id: 10, label: '2026-2027' })
  const seen = []
  const d = { id: 'ecd_1', classId: 'k1', subject: 'Math', termsUsed: ['1', '2', '3'], terms: { 1: { comps: [{ id: 'c1', name: 'Counts' }], marks: {}, next: 2 }, 2: { comps: [], marks: {}, next: 1 }, 3: { comps: [], marks: {}, next: 1 } } }
  const restore = fake({
    'GET /api/years/10/classes/k1/desc': [200, [d]],
    'PUT /api/years/10/classes/k1/desc/ecd_1/mark': (c) => [200, c.body],
  }, seen)
  try {
    assert.equal((await listDescs('k1')).length, 1)
    const got = await getDesc('k1', 'math') // same subject, other case
    assert.equal(got.id, 'ecd_1')
    assert.equal(await getDesc('k1', 'Art'), null)
    const r = cleanDesc(got, { classId: 'k1', subject: 'Math' })
    const tapped = { ...r, terms: { ...r.terms, 1: { ...r.terms[1], marks: { l1: { c1: 'D' } } } } }
    await saveDesc(tapped)
    assert.deepEqual(seen.at(-1), { method: 'PUT', url: '/api/years/10/classes/k1/desc/ecd_1/mark', body: { term: '1', learnerId: 'l1', compId: 'c1', level: 'D' } })
  } finally { restore() }
})

test('records of two school years never share a server id', async () => {
  const seen = []
  const row = (id) => ({ id, classId: 'c1', subject: 'Math', preset: 'core', weights: [20, 50, 30], split: [30, 30, 40], termsUsed: ['1', '2', '3'], parts: [], terms: {} })
  const restore = fake({
    'GET /api/years/11/classes/c1/ecr': [200, [row('ecr_a')]],
    'GET /api/years/12/classes/c1/ecr': [200, [row('ecr_b')]],
    'PUT /api/years/11/classes/c1/ecr/ecr_a': (c) => [200, c.body],
    'PUT /api/years/12/classes/c1/ecr/ecr_b': (c) => [200, c.body],
  }, seen)
  try {
    setYear({ id: 11, label: '2026-2027' }); await listRecords('c1')
    setYear({ id: 12, label: '2027-2028' }); await listRecords('c1')
    await saveRecord(rec())
    assert.equal(seen.at(-1).url, '/api/years/12/classes/c1/ecr/ecr_b')
    setYear({ id: 11, label: '2026-2027' }); await saveRecord(rec())
    assert.equal(seen.at(-1).url, '/api/years/11/classes/c1/ecr/ecr_a')
  } finally { restore() }
})

test('"last used" choices go to the year pref table; the side panel, page and report tab stay in this browser', async () => {
  setYear({ id: 13, label: '2026-2027' })
  const store = withStorage()
  const seen = []
  const restore = fake({
    'GET /api/years/13/pref': [200, { lastTerm: '2', classId: 'c9', ecrLast: { classId: 'c9', subjects: { c9: 'Math' } } }],
    'PUT /api/years/13/pref/lastTerm': (c) => [200, c.body],
    'PUT /api/years/13/pref/ecrLast': (c) => [200, c.body],
    'DELETE /api/years/13/pref/printTest': [204, null],
  }, seen)
  try {
    assert.equal(await getMeta('lastTerm'), '2')
    assert.equal(await getMeta('classId'), 'c9')
    assert.equal(await getMeta('printTest', 'none'), 'none') // not saved: the fallback
    assert.deepEqual(await getLast(), { classId: 'c9', subjects: { c9: 'Math' } })
    await setMeta('lastTerm', '3')
    assert.deepEqual(seen.at(-1), { method: 'PUT', url: '/api/years/13/pref/lastTerm', body: { value: '3' } })
    await setLast({ classId: 'c2', subjects: {} })
    assert.deepEqual(seen.at(-1).body, { value: { classId: 'c2', subjects: {} } })
    await remove('meta', 'printTest')
    assert.equal(seen.at(-1).method, 'DELETE')
    const calls = seen.length
    await setMeta('sidebar', 'collapsed'); await setMeta('step', 'classes'); await setMeta('reportTab', 'results'); await setMeta('theme', 'dark')
    assert.equal(seen.length, calls) // no call to the server
    assert.equal(store.get('katuwang.sidebar'), 'collapsed')
    assert.equal(await getMeta('step'), 'classes')
    assert.equal(await getMeta('reportTab'), 'results')
    assert.equal(await getMeta('theme'), 'dark')
    assert.equal(await getMeta('sidebar'), 'collapsed')
  } finally { restore(); delete globalThis.localStorage }
})

test('a meta key nobody moved is refused and nothing is sent (the old route is gone)', async () => {
  const seen = []
  const restore = fake({}, seen)
  try {
    await assert.rejects(put('meta', { id: 'somethingElse', value: '75' }), /Unknown setting/)
    assert.equal(seen.length, 0)
  } finally { restore() }
})

test('wiring: no screen keeps class records in the old meta store; the class delete needs no hand-made loop', () => {
  const store = read('lib/ecrStore.js')
  assert.ok(!/getAll\('meta'\)|remove\('meta'|`ecr:|`ecd:|ecrId|descId/.test(store))
  assert.ok(!/deleteRecords/.test(read('lib/classStore.js') + read('lib/backupStore.js') + read('lib/ecrStore.js')))
  assert.ok(!/console\.|sessionStorage|localStorage/.test(store + read('lib/ecrDiff.js')))
})
