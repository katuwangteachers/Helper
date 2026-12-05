// plan "update" S2: the helpers behind Settings > Updates and the version line in About.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { updateStatus, updateSetAuto, updateCheck, updateDownload, updateApply, updateRollback, checkMessageKey, versionText, UpdateError } from '../lib/update.js'

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const fake = (status, body, seen = []) => async (url, options) => { seen.push({ url, options }); return { ok: status >= 200 && status < 300, status, statusText: 'x', json: async () => body } }
const withFetch = async (impl, fn) => { const old = globalThis.fetch; globalThis.fetch = impl; try { return await fn() } finally { globalThis.fetch = old } }

test('versionText shows only a real x.y.z', () => {
  assert.equal(versionText({ version: '0.1.2' }), '0.1.2')
  for (const v of [undefined, null, '', '1.2', '1.2.3-beta', 'v1.2.3', 12, '<b>1.2.3</b>']) assert.equal(versionText({ version: v }), '', String(v))
  assert.equal(versionText(null), '')
})

test('updateStatus reads /api/update/status and returns the answer', async () => {
  const seen = []
  const st = await withFetch(fake(200, { version: '0.1.2', enabled: true, auto: true }, seen), () => updateStatus())
  assert.equal(st.version, '0.1.2')
  assert.equal(seen[0].url, '/api/update/status')
  assert.equal(seen[0].options.method, 'GET')
})

test('updateSetAuto sends a real boolean with PUT', async () => {
  const seen = []
  await withFetch(fake(200, { auto: false }, seen), () => updateSetAuto(0))
  assert.equal(seen[0].url, '/api/update/settings')
  assert.equal(seen[0].options.method, 'PUT')
  assert.deepEqual(JSON.parse(seen[0].options.body), { auto: false })
})

test('a server without the route (404) or no server gives an UpdateError, never a crash', async () => {
  await assert.rejects(withFetch(fake(404, {}), () => updateStatus()), (e) => e instanceof UpdateError && e.status === 404)
  await assert.rejects(withFetch(async () => { throw new Error('down') }, () => updateStatus()), (e) => e instanceof UpdateError && e.code === 'offline')
  await assert.rejects(withFetch(fake(401, { error: 'Sign in first.', code: 'sign_in_required' }), () => updateStatus()), (e) => e.code === 'sign_in_required' && e.message === 'Sign in first.')
})

test('About shows the version after Open-source notices, only when the server gave one', () => {
  const about = read('components/AboutDialog.jsx')
  assert.match(about, /updateStatus\(\)\.then\(\(st\) => setVersion\(versionText\(st\)\)\)\.catch\(\(\) => \{\}\)/)
  assert.ok(about.indexOf('Open-source notices') < about.indexOf("{version && <span className=\"ab-ver\">"))
})

test('updateCheck posts a real boolean: quiet check or Check now', async () => {
  const seen = []
  await withFetch(fake(200, { result: 'skipped' }, seen), async () => { await updateCheck(true); await updateCheck(); await updateCheck('yes') })
  assert.deepEqual(seen.map((c) => [c.url, c.options.method, JSON.parse(c.options.body).auto]), [['/api/update/check', 'POST', true], ['/api/update/check', 'POST', false], ['/api/update/check', 'POST', false]])
})

test('checkMessageKey: every result has words, a quiet result has none, an unknown one counts as offline', () => {
  assert.equal(checkMessageKey('available'), 'update.available')
  assert.equal(checkMessageKey('skipped'), '')
  assert.equal(checkMessageKey('refused'), 'update.refused')
  assert.equal(checkMessageKey('something new'), 'update.offline')
  assert.equal(checkMessageKey('toString'), 'update.offline')
})

test('updateDownload posts to /api/update/download and reports a refusal', async () => {
  const seen = []
  const st = await withFetch(fake(202, { state: 'downloading', progress: 0 }, seen), () => updateDownload())
  assert.equal(st.state, 'downloading')
  assert.deepEqual([seen[0].url, seen[0].options.method], ['/api/update/download', 'POST'])
  await withFetch(fake(409, { error: 'There is no update to download.', code: 'nothing_to_download' }), async () => {
    await assert.rejects(() => updateDownload(), (e) => e instanceof UpdateError && e.status === 409 && e.code === 'nothing_to_download')
  })
})

test('updateApply and updateRollback post to their routes and pass on reload: true', async () => {
  const seen = []
  const a = await withFetch(fake(200, { reload: true, version: '0.2.0' }, seen), () => updateApply())
  const r = await withFetch(fake(200, { reload: true, version: '0.1.2' }, seen), () => updateRollback())
  assert.deepEqual([a.reload, r.reload], [true, true])
  assert.deepEqual(seen.map((c) => [c.url, c.options.method]), [['/api/update/apply', 'POST'], ['/api/update/rollback', 'POST']])
  await withFetch(fake(409, { error: 'x', code: 'needs_restart' }), async () => {
    await assert.rejects(() => updateApply(), (e) => e.code === 'needs_restart')
  })
})

// ---- S7: the card, the chip, the hook and their words
import { phaseOf, actionOf, needsRestart, chipPhase, errorText, lastApplyText, updateText, waitForRestart, UPDATE_TEXT, ERROR_TEXT, LAST_APPLY_TEXT, CHECK_MESSAGES } from '../lib/update.js'
import { FIL } from '../lib/lang.js'

test('phaseOf and actionOf: one button at a time', () => {
  assert.equal(phaseOf(null), 'idle')
  assert.equal(phaseOf({ enabled: false, state: 'available' }), 'off')
  assert.equal(phaseOf({ enabled: true, state: 'weird' }), 'current')
  assert.equal(actionOf({ enabled: true, state: 'available', available: {} }), 'download')
  assert.equal(actionOf({ enabled: true, state: 'ready', available: {} }), 'apply')
  assert.equal(actionOf({ enabled: true, state: 'error', error: 'download_failed', available: {} }), 'download')
  assert.equal(actionOf({ enabled: true, state: 'error', error: 'x', available: null }), '')
  assert.equal(actionOf({ enabled: true, state: 'downloading', available: {} }), '')
  assert.equal(actionOf({ enabled: false, state: 'available', available: {} }), '')
  assert.equal(actionOf(null), '')
})

test('needsRestart only for a full update; the chip only when there is something to do', () => {
  assert.equal(needsRestart({ available: { kind: 'full' } }), true)
  assert.equal(needsRestart({ available: { kind: 'web' } }), false)
  assert.equal(needsRestart({ available: null }), false)
  assert.equal(chipPhase({ enabled: true, state: 'ready' }), 'ready')
  assert.equal(chipPhase({ enabled: true, state: 'available' }), 'available')
  for (const st of [null, { enabled: true, state: 'current' }, { enabled: true, state: 'error' }, { enabled: false, state: 'ready' }]) assert.equal(chipPhase(st), '')
})

test('every word the update screens can show has a Filipino line', () => {
  const all = [...Object.values(UPDATE_TEXT), ...Object.values(ERROR_TEXT), ...Object.values(LAST_APPLY_TEXT), errorText('unknown-word')]
  for (const text of all) assert.ok(Object.hasOwn(FIL, text), `no Filipino for: ${text}`)
  for (const key of Object.values(CHECK_MESSAGES).filter(Boolean)) assert.ok(updateText(key), `no English for ${key}`)
  for (const file of ['components/UpdatesCard.jsx', 'components/UpdateChip.jsx']) {
    const src = read(file)
    for (const m of src.matchAll(/t\('((?:[^'\\]|\\.)+)'\)/g)) assert.ok(Object.hasOwn(FIL, m[1].replace(/\\'/g, "'")), `${file}: no Filipino for: ${m[1]}`)
    for (const m of src.matchAll(/'([A-Z][^']{3,})'/g)) if (/^[A-Z][a-z]/.test(m[1]) && /[ .]/.test(m[1]) && !/^(Katuwang|The update is downloaded|A new|Downloading|Loading|Updates are|Katuwang is)/.test(m[1])) assert.ok(Object.hasOwn(FIL, m[1]) || /^(Loading|Try)/.test(m[1]), `${file}: check text ${m[1]}`)
  }
  assert.equal(lastApplyText({ result: 'ok' }), 'Katuwang was updated.')
  assert.equal(lastApplyText({ result: 'hacked' }), '')
  assert.equal(lastApplyText(null), '')
})

test('the card never shows technical words', () => {
  const words = [...Object.values(UPDATE_TEXT), ...Object.values(ERROR_TEXT), ...Object.values(LAST_APPLY_TEXT), read('components/UpdatesCard.jsx')].join(' ')
  for (const bad of ['sha256', 'signature', 'manifest', 'Ed25519']) assert.ok(!words.includes(bad), bad)
})

test('waitForRestart waits for the app to go away, then to answer again', async () => {
  const answers = [() => ({ version: '0.1.2' }), () => { throw new Error('down') }, () => { throw new Error('down') }, () => ({ version: '0.1.3' })]
  let i = 0
  const r = await waitForRestart({ ask: async () => answers[Math.min(i++, 3)](), sleep: async () => {}, tries: 10 })
  assert.deepEqual(r, { up: true, version: '0.1.3' })
})

test('waitForRestart does not return the old app that has not closed yet, but gives up after the grace polls', async () => {
  let calls = 0
  const r = await waitForRestart({ ask: async () => { calls += 1; return { version: '0.1.2' } }, sleep: async () => {}, tries: 10, graceTries: 4 })
  assert.equal(r.up, true)
  assert.equal(calls, 5) // polls 0-3 ignored, the 5th is accepted
  const never = await waitForRestart({ ask: async () => { throw new Error('down') }, sleep: async () => {}, tries: 5 })
  assert.deepEqual(never, { up: false, version: '' })
})

test('the chip, the card and the settings page are wired', () => {
  assert.match(read('App.jsx'), /useUpdate\(\)/)
  assert.match(read('App.jsx'), /<UpdateChip update=\{update\}/)
  assert.match(read('App.jsx'), /<SettingsPage onGo=\{go\} update=\{update\}/)
  assert.match(read('pages/SettingsPage.jsx'), /<UpdatesCard update=\{update\}/)
  assert.match(read('components/useUpdate.js'), /window\.location\.reload\(\)/)
})

// ---- S9: Load update file
import { updateLoad } from '../lib/update.js'
test('updateLoad sends every picked file in one form and no JSON header', async () => {
  const seen = []
  const files = [new File(['{}'], 'latest.json'), new File(['zz'], 'web-1.2.3.zip')]
  const st = await withFetch(fake(200, { state: 'ready' }, seen), () => updateLoad(files))
  assert.equal(st.state, 'ready')
  assert.equal(seen[0].url, '/api/update/load')
  assert.equal(seen[0].options.method, 'POST')
  assert.ok(seen[0].options.body instanceof FormData)
  assert.deepEqual(seen[0].options.body.getAll('files').map((f) => f.name), ['latest.json', 'web-1.2.3.zip'])
  assert.equal(seen[0].options.headers, undefined)
})

test('updateLoad carries the server code and words on a refusal, and offline when fetch fails', async () => {
  const err = await withFetch(fake(409, { code: 'missing_file', error: 'Also choose the file web-1.2.3.zip.' }), () => updateLoad([new File(['{}'], 'latest.json')])).catch((e) => e)
  assert.ok(err instanceof UpdateError)
  assert.deepEqual([err.code, err.status, err.message], ['missing_file', 409, 'Also choose the file web-1.2.3.zip.'])
  const off = await withFetch(async () => { throw new Error('x') }, () => updateLoad([])).catch((e) => e)
  assert.equal(off.code, 'offline')
})

test('every server refusal code of the load route has translated words, and the card has the button', () => {
  for (const code of ['refused', 'bad_files', 'too_large', 'current', 'too_old', 'off', 'bad_download', 'bad_package', 'no_space', 'stage_failed']) {
    assert.notEqual(errorText(code), errorText('unknown-word'), code)
    assert.ok(Object.hasOwn(FIL, errorText(code)), `no Filipino for ${code}`)
  }
  assert.match(read('components/UpdatesCard.jsx'), /Load update file/)
  assert.match(read('components/UpdatesCard.jsx'), /type="file" multiple/)
  assert.ok(Object.hasOwn(FIL, updateText('update.loaded')))
})
