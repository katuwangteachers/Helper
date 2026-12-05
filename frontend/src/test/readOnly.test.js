// accounts A8c (part 3): archived school years are read only in the screens, a school year can be deleted by typing its label,
// and the old browser database and the generic /api/db routes are gone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { READ_ONLY_TIP, READ_ONLY_NOTE, ReadOnlyError, isReadOnlyYear, lock } from '../lib/readOnly.js'
import { deleteYear, YearError } from '../lib/years.js'
import { setYear, put, get, getAll, remove, clear, byIndex, setMeta, getMeta, yearRequest } from '../db/db.js'
import { FIL } from '../lib/lang.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')

function fake(routes, seen = []) {
  const old = globalThis.fetch
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method || 'GET'
    seen.push({ method, url, body: options.body ? JSON.parse(options.body) : undefined })
    const hit = routes[`${method} ${url}`]
    const [status, body] = hit || [404, { error: 'none' }]
    return { ok: status >= 200 && status < 300, status, statusText: 'x', text: async () => JSON.stringify(body ?? {}), json: async () => body, headers: { get: () => 'application/json' } }
  }
  return () => { globalThis.fetch = old }
}
const ARCHIVED = { id: 4, label: '2025-2026', readOnly: true }
const OPEN = { id: 5, label: '2026-2027', readOnly: false }
const CLASS = { id: 'c1', schoolYear: '2025-2026', grade: '7', section: 'Rizal', adviser: '' }

test('the helpers: lock() adds disabled and the reason only while archived', () => {
  assert.deepEqual(lock(false), {})
  assert.deepEqual(lock(true), { disabled: true, title: READ_ONLY_TIP })
  assert.deepEqual(lock(true, 'x'), { disabled: true, title: 'x' })
  assert.equal(isReadOnlyYear({ readOnly: true }), true)
  assert.equal(isReadOnlyYear({ readOnly: false }), false)
  assert.equal(isReadOnlyYear(null), false)
  assert.equal(new ReadOnlyError().message, READ_ONLY_TIP)
})

test('an archived year: every write is stopped before it is sent, reading still works', async () => {
  setYear(ARCHIVED)
  const seen = []
  const restore = fake({ 'GET /api/years/4/classes': [200, [{ id: 'c1', grade: '7', section: 'Rizal', adviser: '' }]] }, seen)
  try {
    assert.equal((await getAll('classes')).length, 1) // reading is fine
    await assert.rejects(put('classes', CLASS), ReadOnlyError)
    await assert.rejects(put('learners', { id: 'l1', classId: 'c1', lastName: 'A', firstName: 'B' }), ReadOnlyError)
    await assert.rejects(put('tests', { id: 't1', classId: 'c1', parts: [], key: [] }), ReadOnlyError)
    await assert.rejects(put('scores', { id: 's', testId: 't1', learnerId: 'l1' }), ReadOnlyError)
    await assert.rejects(remove('classes', 'c1'), ReadOnlyError)
    await assert.rejects(remove('scores', 's'), ReadOnlyError)
    await assert.rejects(clear('classes'), ReadOnlyError)
    await assert.rejects(yearRequest('/classes/c1/ecr', { method: 'POST', body: '{}' }), ReadOnlyError)
    await assert.rejects(yearRequest('/classes/c1/ecr/e1/cell', { method: 'PUT', body: '{}' }), ReadOnlyError)
    await assert.rejects(setMeta('lastTerm', '2'), ReadOnlyError) // a choice kept in the year's own database
    assert.deepEqual(seen.filter((x) => x.method !== 'GET'), [], 'nothing was written')
  } finally { restore() }
})

test('an archived year: the settings of this computer and this device still save', async () => {
  setYear(ARCHIVED)
  const seen = []
  const restore = fake({ 'PUT /api/settings/passPct': [200, {}] }, seen)
  try {
    await setMeta('passPct', '75') // app.db, shared by every year
    assert.deepEqual(seen.at(-1), { method: 'PUT', url: '/api/settings/passPct', body: { value: '75' } })
  } finally { restore() }
})

test('an open year (or one reactivated): writes go out as before', async () => {
  setYear(OPEN)
  const seen = []
  const restore = fake({ 'PUT /api/years/5/classes/c1': [200, {}] }, seen)
  try {
    await put('classes', { ...CLASS, schoolYear: '2026-2027' })
    assert.equal(seen.at(-1).url, '/api/years/5/classes/c1')
    setYear({ ...OPEN, readOnly: true })
    await assert.rejects(put('classes', CLASS), ReadOnlyError) // archived a moment later: stopped
    setYear({ ...OPEN, readOnly: false })
    await put('classes', { ...CLASS, schoolYear: '2026-2027' }) // reactivated: goes out again
    assert.equal(seen.length, 2)
  } finally { restore() }
})

test('the old routes are gone: unknown stores, keys and bulk calls are refused and nothing is sent', async () => {
  setYear(OPEN)
  const seen = []
  const restore = fake({}, seen)
  try {
    await assert.rejects(put('nope', { id: 'x' }), /Unknown database store/)
    await assert.rejects(put('profile', { id: 'other' }), /Unknown record/)
    await assert.rejects(put('meta', { id: 'madeUp', value: 1 }), /Unknown setting/)
    await assert.rejects(get('meta', 'madeUp'), /Unknown setting/)
    await assert.rejects(remove('meta', 'madeUp'), /Unknown setting/)
    await assert.rejects(remove('profile', 'school'), /not supported/)
    await assert.rejects(clear('learners'), /not supported/)
    await assert.rejects(byIndex('meta', 'byThing', 1), /Unknown index/)
    assert.equal(await get('profile', 'other'), undefined)
    assert.equal(seen.length, 0)
  } finally { restore() }
})

test('the backup reads the settings and the current year\'s choices as rows', async () => {
  setYear(OPEN)
  const restore = fake({ 'GET /api/settings': [200, { lang: 'fil', passPct: '75' }], 'GET /api/years/5/pref': [200, { lastTerm: '2' }], 'GET /api/years': [200, { years: [OPEN], currentId: 5 }] })
  try {
    const rows = await getAll('meta')
    assert.deepEqual(rows.map((r) => r.id).sort(), ['lang', 'lastTerm', 'passPct'])
    assert.equal(await getMeta('lang'), 'fil')
  } finally { restore() }
})

test('deleteYear: DELETE with the typed label; a wrong label shows the server message', async () => {
  const seen = []
  let restore = fake({ 'DELETE /api/years/5': [200, { years: [], currentId: null }] }, seen)
  try {
    assert.deepEqual(await deleteYear(5, '2026-2027'), { years: [], currentId: null })
    assert.deepEqual(seen.at(-1), { method: 'DELETE', url: '/api/years/5', body: { confirm: '2026-2027' } })
  } finally { restore() }
  restore = fake({ 'DELETE /api/years/5': [400, { error: 'Type the school year exactly as shown to delete it.', code: 'confirm_label' }] })
  try {
    await assert.rejects(deleteYear(5, 'x'), (e) => e instanceof YearError && e.code === 'confirm_label' && e.status === 400)
  } finally { restore() }
})

test('every new screen text has a Filipino line', () => {
  const texts = [READ_ONLY_TIP, READ_ONLY_NOTE, 'Delete this school year', 'Delete school year', 'Type the school year to confirm',
    'Create a school year database to start working.', 'Everything in this school year will be deleted from this computer: classes, learners, tests, answer sheets and class records. A backup copy is kept in the backups folder first.',
    'Read only', 'Cancel', 'Something went wrong.', 'No school year', 'Create database']
  for (const m of texts) assert.ok(FIL[m], m)
})

test('wiring: the delete dialog asks for the label, the app tells the screens, the old browser database is gone', () => {
  const dlg = read('components/YearDeleteDialog.jsx')
  assert.match(dlg, /typed\.trim\(\) === year\.label/)
  assert.match(dlg, /disabled=\{!match \|\| busy\}/)
  const app = read('App.jsx')
  assert.match(app, /<ReadOnlyProvider value=\{cur\?\.readOnly\}>/)
  assert.match(app, /<YearDeleteDialog /)
  assert.match(app, /noYearCard/)
  assert.match(read('pages/SchoolPage.jsx'), /onDeleteYear/)
  const db = read('db/db.js')
  assert.ok(!/\/api\/db|indexedDB|localStorage|ensureLegacyMigrated|MIGRATION_KEY|readLegacyData/.test(db))
  for (const f of ['lib/readOnly.js', 'components/ReadOnly.jsx', 'components/YearDeleteDialog.jsx']) assert.ok(!/console\.|localStorage|sessionStorage|indexedDB/.test(read(f)), f)
})

test('wiring: every screen that changes data is locked while a year is archived', () => {
  const count = (f, re) => (read(f).match(re) || []).length
  assert.ok(count('pages/ClassesPage.jsx', /\{\.\.\.lock\(/g) >= 9) // add class x2, edit, delete, add learner, import x2, learner edit and delete
  assert.match(read('pages/ClassesPage.jsx'), /<ReadOnlyNote \/>/)
  const test = read('pages/TestPage.jsx')
  assert.match(test, /<fieldset className="ro-fields" disabled=\{ro\}>/)
  assert.ok(count('pages/TestPage.jsx', /\{\.\.\.lock\(\)\}/g) >= 3) // new, duplicate, delete
  assert.match(test, /if \(ro\) return \/\/ an archived year is never saved to/)
  const check = read('pages/CheckPage.jsx')
  for (const fn of ['saveAll', 'rescoreAll', 'useAsKey']) assert.match(check, new RegExp(`${fn} = async \\(\\) => \\{\\n    if \\(ro`))
  assert.ok(count('pages/CheckPage.jsx', /\|\| ro\}/g) >= 3)
  const rec = read('pages/RecordPage.jsx')
  assert.match(rec, /if \(ro\) return \/\/ an archived year is never saved to/)
  assert.ok(count('pages/RecordPage.jsx', /\{\.\.\.lock\(\)\}/g) >= 2)
  assert.match(read('components/EcrSheet.jsx'), /readOnly=\{ro\}/)
  assert.ok(count('components/EcrSheet.jsx', /\{\.\.\.lock\(/g) >= 2)
  assert.match(read('components/DescRecord.jsx'), /if \(ro\) return \/\/ an archived year is never saved to/)
  assert.ok(count('components/DescRecord.jsx', /\{\.\.\.lock\(/g) >= 4)
  assert.match(read('pages/BackupPage.jsx'), /busy \|\| ro/)
  assert.match(read('pages/SchoolPage.jsx'), /<fieldset className="ro-fields grid2" disabled=\{ro\}>/)
})
