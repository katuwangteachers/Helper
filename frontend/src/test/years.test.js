// accounts A8a: school-year calls and rules, the migration report rows, the Filipino lines, and the wiring of the new screens.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  YearError, labelProblem, suggestLabel, currentYear, yearByLabel, legacyTotal, needsLegacyMove, legacyRows,
  listYears, createYear, openYear, archiveYear, reactivateYear, legacyPreview, legacyRun, LEGACY_LABELS,
} from '../lib/years.js'
import { FIL } from '../lib/lang.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')
const fakeFetch = (status, body, seen = []) => async (url, options) => {
  seen.push({ url, options })
  return { ok: status >= 200 && status < 300, status, statusText: 'x', json: async () => body }
}
const withFetch = async (fn, impl) => { const old = globalThis.fetch; globalThis.fetch = impl; try { return await fn() } finally { globalThis.fetch = old } }

test('labelProblem follows the server rule', () => {
  assert.equal(labelProblem('2026-2027'), null)
  assert.equal(labelProblem(' 2026-2027 '), null)
  assert.ok(labelProblem('2026-2028'))
  assert.ok(labelProblem('26-27'))
  assert.ok(labelProblem('1999-2000'))
  assert.ok(labelProblem("2026-2027'; DROP TABLE school_year;--"))
  assert.ok(labelProblem(null))
})

test('suggestLabel: profile year first, else the year after the newest', () => {
  assert.equal(suggestLabel([], '2026-2027'), '2026-2027')
  assert.equal(suggestLabel([{ label: '2026-2027' }], '2026-2027'), '2027-2028')
  assert.equal(suggestLabel([{ label: '2025-2026' }, { label: '2026-2027' }], 'bad'), '2027-2028')
  assert.equal(suggestLabel([], ''), '')
  assert.equal(suggestLabel([{ label: '2025-2026' }], '2026-2027'), '2026-2027')
})

test('current year and lookup by label', () => {
  const st = { years: [{ id: 1, label: '2025-2026' }, { id: 2, label: '2026-2027' }], currentId: 2 }
  assert.equal(currentYear(st).label, '2026-2027')
  assert.equal(yearByLabel(st, '2025-2026').id, 1)
  assert.equal(yearByLabel(st, '2030-2031'), null)
  assert.equal(currentYear(null), null)
})

test('legacy report: totals, rows and when the move is offered', () => {
  const rep = { status: 'preview', legacy: { classes: 2, learners: 60, tests: 0, scores: 5, scans: 0, ecr: 1, desc: 0 }, imported: { classes: 2, learners: 59 }, skipped: { learners: 1 } }
  assert.equal(legacyTotal(rep), 68)
  assert.equal(needsLegacyMove(rep), true)
  assert.equal(needsLegacyMove({ ...rep, status: 'done' }), false)
  assert.equal(needsLegacyMove({ status: 'preview', legacy: { classes: 0 } }), false)
  assert.equal(needsLegacyMove(null), false)
  const rows = legacyRows(rep)
  assert.deepEqual(rows.map((r) => r.key), ['classes', 'learners', 'scores', 'ecr'])
  assert.deepEqual(rows.find((r) => r.key === 'learners'), { key: 'learners', label: 'Learners', found: 60, moved: 59, skipped: 1 })
  assert.equal(rows.find((r) => r.key === 'ecr').moved, 0)
})

test('API call shapes', async () => {
  const seen = []
  await withFetch(async () => {
    await listYears()
    await createYear({ label: '2026-2027' })
    await createYear({ label: '2027-2028', carry: 'promote', carryFrom: 3 })
    await openYear(4); await archiveYear(4); await reactivateYear(4)
    await legacyPreview(); await legacyRun()
  }, fakeFetch(200, {}, seen))
  const call = (i) => [seen[i].url, seen[i].options.method || 'GET', seen[i].options.body]
  assert.deepEqual(call(0), ['/api/years', 'GET', undefined])
  assert.deepEqual(call(1), ['/api/years', 'POST', JSON.stringify({ label: '2026-2027', carry: 'none' })])
  assert.deepEqual(call(2), ['/api/years', 'POST', JSON.stringify({ label: '2027-2028', carry: 'promote', carryFrom: 3 })])
  assert.equal(seen[3].url, '/api/years/4/open')
  assert.equal(seen[4].url, '/api/years/4/archive')
  assert.equal(seen[5].url, '/api/years/4/reactivate')
  assert.deepEqual(call(6), ['/api/migrate/legacy', 'GET', undefined])
  assert.equal(seen[7].options.method, 'POST')
})

test('a year id in a URL is always a number', async () => {
  const seen = []
  await withFetch(() => openYear("1/../../auth/logout").catch(() => {}), fakeFetch(200, {}, seen))
  assert.ok(!seen.length || /\/api\/years\/NaN\/open/.test(seen[0].url))
})

test('errors: server text kept, 401 tells the gate, offline is readable', async () => {
  await assert.rejects(withFetch(() => createYear({ label: 'x' }), fakeFetch(400, { error: 'Write the school year like 2026-2027.', code: 'bad_label' })),
    (e) => e instanceof YearError && e.status === 400 && e.code === 'bad_label' && /2026-2027/.test(e.message))
  let signedOut = 0
  const on = () => { signedOut += 1 }
  globalThis.addEventListener = globalThis.addEventListener || (() => {})
  const old = globalThis.dispatchEvent
  globalThis.dispatchEvent = (e) => { if (e.type === 'katuwang:signed-out') on() }
  try { await assert.rejects(withFetch(() => listYears(), fakeFetch(401, { error: 'x' }))) } finally { globalThis.dispatchEvent = old }
  assert.equal(signedOut, 1)
  await assert.rejects(withFetch(() => listYears(), async () => { throw new TypeError('fail') }), (e) => e.code === 'offline')
})

test('every new screen text has a Filipino line', () => {
  const texts = [
    'School year database', 'No school year', 'Read only', 'Archived', 'No school year database yet.', 'Create database', 'Create database for',
    'Archive this school year (read only)', 'Reactivate this school year', 'Database ready', 'Open school year', 'Carry over', 'Carry over from',
    'Start empty', 'Copy the classes', 'Copy classes and learners one grade up', 'Move your records to school-year databases', 'Your records were moved',
    'School years', 'Records', 'Found', 'Will move', 'Left out', 'Things Katuwang fixed or left out', 'Not now', 'Moving...', 'Move my records',
    'Write the school year like 2026-2027.', 'A school year runs from one year to the next, for example 2026-2027.',
    ...Object.values(LEGACY_LABELS),
  ]
  for (const m of texts) assert.ok(FIL[m], m)
})

test('wiring: the year menu is not in the top bar; create, archive, reactivate and delete are on School; no browser storage, nothing logged', () => {
  const app = read('App.jsx')
  assert.ok(!/YearSwitcher/.test(app), 'the header year button is gone (the school year is shown beside the school name)')
  assert.match(app, /onYearState=\{applyYears\} onDeleteYear=\{setYearDelete\}/)
  const school = read('pages/SchoolPage.jsx')
  for (const k of ['archiveYear', 'reactivateYear', 'onDeleteYear', 'onOpenYear']) assert.match(school, new RegExp(k))
  assert.match(app, /<YearDialog /)
  assert.match(app, /<LegacyMoveDialog /)
  assert.match(app, /legacyPreview\(\)/)
  assert.match(read('pages/SchoolPage.jsx'), /onCreateYear/)
  for (const f of ['lib/years.js', 'components/YearDialog.jsx', 'components/LegacyMoveDialog.jsx']) {
    const s = read(f)
    assert.ok(!/localStorage|sessionStorage|indexedDB|console\./.test(s), f)
  }
})
