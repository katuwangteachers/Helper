// accounts A9c: the whole-app backup calls, the early file checks, the restore pop-up rows, the Filipino lines, and the wiring of the new Backup page.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ZIP_EXT, ZIP_MAX_BYTES, BackupError, zipFileName, safeDownloadName, downloadWholeBackup, inspectBackupFile, restoreBackupFile,
  pickProblem, yearRows, totalsOf, PICK_ACCEPT, isOldFormat, oldNotes,
} from '../lib/backupZip.js'
import { FIL } from '../lib/lang.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')
const reply = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300, status, statusText: 'x',
  json: async () => body, blob: async () => new Blob(['zip']), headers: { get: (k) => headers[k] ?? null },
})
const withFetch = async (impl, fn) => { const old = globalThis.fetch; globalThis.fetch = impl; try { return await fn() } finally { globalThis.fetch = old } }
const file = (name, size = 10) => ({ name, size })

test('file names: ours only, else the date name', () => {
  assert.equal(zipFileName(new Date(2026, 11, 2, 9, 5)), 'katuwang-backup-2026-12-02-0905.zip')
  assert.equal(safeDownloadName('attachment; filename=katuwang-backup-2026-12-02-0905.zip'), 'katuwang-backup-2026-12-02-0905.zip')
  assert.equal(safeDownloadName('attachment; filename="katuwang-backup-2026-12-02-0905.zip"'), 'katuwang-backup-2026-12-02-0905.zip')
  assert.equal(safeDownloadName('attachment; filename=../../evil.exe', 'x.zip'), 'x.zip')
  assert.equal(safeDownloadName('attachment; filename=katuwang-backup-a/b.zip', 'x.zip'), 'x.zip')
  assert.equal(safeDownloadName(null, 'x.zip'), 'x.zip')
})

test('pickProblem: old files, wrong type, empty, too big, fine', () => {
  assert.equal(pickProblem(file('katuwang-backup-2026-12-02-0905.zip')), null)
  assert.equal(pickProblem(file('A.ZIP')), null)
  assert.equal(pickProblem(file('old.katuwang')), null) // the server converts it (A9d)
  assert.equal(pickProblem(file('old.JSON')), null)
  assert.match(pickProblem(file('notes.txt')), /\.zip/)
  assert.match(PICK_ACCEPT, /\.katuwang/)
  assert.match(pickProblem(file('a.zip', 0)), /empty/)
  assert.match(pickProblem(file('a.zip', ZIP_MAX_BYTES + 1)), /too big/)
  assert.ok(pickProblem(null))
})

test('year rows and totals', () => {
  const info = { years: [{ label: '2025-2026', status: 'archived', classes: 2, learners: 60, tests: 4 }, { label: '2026-2027', status: 'active', classes: 3, learners: '90', tests: 1 }, { label: 'x' }] }
  const rows = yearRows(info)
  assert.deepEqual(rows[0], { label: '2025-2026', archived: true, classes: 2, learners: 60, tests: 4 })
  assert.equal(rows[1].archived, false)
  assert.equal(rows[1].learners, 90)
  assert.deepEqual(rows[2], { label: 'x', archived: false, classes: 0, learners: 0, tests: 0 })
  assert.deepEqual(totalsOf(info), { classes: 5, learners: 150, tests: 5 })
  assert.deepEqual(yearRows(null), [])
  assert.deepEqual(totalsOf({}), { classes: 0, learners: 0, tests: 0 })
})

test('download: POST /api/backup, the file is saved under a safe name', async () => {
  const seen = []
  const clicks = []
  const oldDoc = globalThis.document; const oldURL = globalThis.URL.createObjectURL; const oldRevoke = globalThis.URL.revokeObjectURL
  globalThis.document = { body: { appendChild() {} }, createElement: () => { const a = { click() { clicks.push(a.download) }, remove() {} }; return a } }
  globalThis.URL.createObjectURL = () => 'blob:x'
  globalThis.URL.revokeObjectURL = () => {}
  try {
    const name = await withFetch(async (url, options) => { seen.push({ url, options }); return reply(200, {}, { 'Content-Disposition': 'attachment; filename=katuwang-backup-2026-12-02-0930.zip' }) }, downloadWholeBackup)
    assert.equal(name, 'katuwang-backup-2026-12-02-0930.zip')
    assert.deepEqual(clicks, [name])
    assert.equal(seen[0].url, '/api/backup')
    assert.equal(seen[0].options.method, 'POST')
    assert.equal(seen[0].options.credentials, 'same-origin')
  } finally { globalThis.document = oldDoc; globalThis.URL.createObjectURL = oldURL; globalThis.URL.revokeObjectURL = oldRevoke }
})

test('inspect and restore send the file as a form; the password goes only to restore', async () => {
  const seen = []
  const impl = async (url, options) => { seen.push({ url, options }); return reply(200, { ok: true, school: 'S', years: [] }) }
  const f = new Blob(['zip'])
  await withFetch(impl, async () => { await inspectBackupFile(f); await restoreBackupFile(f, 'secret-pw') })
  assert.equal(seen[0].url, '/api/backup/inspect')
  assert.equal(seen[1].url, '/api/backup/restore')
  for (const s of seen) { assert.equal(s.options.method, 'POST'); assert.ok(s.options.body instanceof FormData); assert.equal(s.options.headers, undefined) } // the browser adds the boundary
  assert.ok(seen[0].options.body.get('file'))
  assert.equal(seen[0].options.body.get('password'), null)
  assert.equal(seen[1].options.body.get('password'), 'secret-pw')
})

test('errors: the server message, the pause, offline, and 401 only ends the session outside restore', async () => {
  const events = []
  const oldDispatch = globalThis.dispatchEvent
  globalThis.dispatchEvent = (e) => { events.push(e.type); return true }
  try {
    await assert.rejects(withFetch(async () => reply(401, { error: 'The password is not right.', code: 'wrong_password', retryAfter: 30 }), () => restoreBackupFile(new Blob(['z']), 'x')),
      (e) => e instanceof BackupError && e.message === 'The password is not right.' && e.code === 'wrong_password' && e.retryAfter === 30 && e.status === 401)
    assert.deepEqual(events, []) // a wrong password is not a lost session
    await assert.rejects(withFetch(async () => reply(401, { error: 'Sign in.' }), () => inspectBackupFile(new Blob(['z']))), BackupError)
    assert.deepEqual(events, ['katuwang:signed-out'])
    await assert.rejects(withFetch(async () => reply(413, { error: 'This file is too large to be a Katuwang backup.', code: 'too_big' }), () => inspectBackupFile(new Blob(['z']))), (e) => e.status === 413 && e.code === 'too_big')
    await assert.rejects(withFetch(async () => { throw new TypeError('network') }, () => inspectBackupFile(new Blob(['z']))), (e) => e.code === 'offline')
    await assert.rejects(withFetch(async () => ({ ok: false, status: 500, statusText: 'Boom', json: async () => { throw new Error('not json') } }), () => inspectBackupFile(new Blob(['z']))), (e) => e.message === 'Boom')
  } finally { globalThis.dispatchEvent = oldDispatch }
})

test('every new screen text has a Filipino line', () => {
  const texts = []
  for (const f of ['pages/BackupPage.jsx', 'components/RestoreDialog.jsx']) {
    for (const m of read(f).matchAll(/\b(?:t|tr|fmt)\(\s*'((?:[^'\\]|\\.)*)'/g)) texts.push(m[1].replace(/\\'/g, "'"))
  }
  for (const m of read('lib/backupZip.js').matchAll(/(?:return|=>)\s*'((?:[^'\\]|\\.)*)'/g)) texts.push(m[1])
  texts.push('Cannot reach Katuwang. Check that it is still running.', 'Something went wrong.')
  assert.ok(texts.length > 25)
  for (const m of new Set(texts)) assert.ok(FIL[m], m)
})
test('placeholders survive translation', () => {
  for (const k of ['Saves everything on this computer in one {ext} file: the school, every school year with its classes, learners, tests, scores and records, and your settings. Your password is not in the file.', 'Too many wrong tries. Try again in {time}.']) {
    assert.ok(FIL[k]); assert.equal(FIL[k].includes('{ext}'), k.includes('{ext}')); assert.equal(FIL[k].includes('{time}'), k.includes('{time}'))
  }
})

test('wiring: the page uses the zip calls, not the old file; the dialog asks for the password; nothing stored or logged', () => {
  const page = read('pages/BackupPage.jsx'); const dlg = read('components/RestoreDialog.jsx'); const store = read('lib/backupStore.js')
  assert.match(page, /downloadWholeBackup/); assert.match(page, /inspectBackupFile/); assert.match(page, /<RestoreDialog/); assert.match(page, /pickProblem/)
  assert.ok(!/parseBackup|restoreBackup\b|downloadBackup\b|file\.text\(\)/.test(page))
  assert.ok(!/exportAll|importAll|downloadBackup|restoreBackup/.test(store))
  assert.match(dlg, /restoreBackupFile\(file, password\)/); assert.match(dlg, /type=\{shown \? 'text' : 'password'\}/); assert.match(dlg, /setPassword\(''\)/)
  assert.ok(!/localStorage|sessionStorage|indexedDB|console\./.test(dlg + read('lib/backupZip.js')))
  assert.match(page, /ZIP_EXT/)
})

test('old-style file: flagged by the server, notes capped', () => {
  assert.equal(isOldFormat({ oldFormat: true }), true)
  assert.equal(isOldFormat({}), false)
  assert.equal(isOldFormat(null), false)
  const info = { oldFormat: true, problems: Array.from({ length: 40 }, (_, i) => `p${i}`), moreProblems: 5 }
  const n = oldNotes(info, 30)
  assert.equal(n.shown.length, 30)
  assert.equal(n.more, 15)
  assert.deepEqual(oldNotes({}), { shown: [], more: 0 })
  assert.deepEqual(oldNotes({ problems: 'x' }), { shown: [], more: 0 })
})

test('wiring: old files are accepted by the page and explained in the pop-up', () => {
  assert.match(read('pages/BackupPage.jsx'), /accept=\{PICK_ACCEPT\}/)
  assert.match(read('components/RestoreDialog.jsx'), /isOldFormat\(info\)/)
  assert.match(read('components/RestoreDialog.jsx'), /oldNotes\(info\)/)
})
