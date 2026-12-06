// plan "license" S5/S6: the helpers, the Filipino lines and the wiring of the License screens.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { licenseStatus, licenseActivate, LicenseError, needsCode, cleanCode, looksLikeCode, dayText, chipOf, noticeDue, noticeKey, noticeText, REMIND_DAYS, showRequestCard, validEmail, cleanName, canCopyRequest, requestText, copyText, licenseRequestGet, licenseRequestSave, deviceProblem, deviceNoticeText, deviceNoticeDue, deviceNoticeKey, licenseReleaseGet, licenseReleaseLoad, parseRelease, releaseFileName, RELEASE_KIND } from '../lib/license.js'
import { FIL } from '../lib/lang.js'
import { PAGES, FOOTER_PAGES, isPage } from '../nav.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')
const st = (o) => ({ enforced: true, state: 'active', daysLeft: 100, licensee: { name: 'Maria', plan: 'yearly', issued: '2026-01-01', expires: '2027-01-01' }, graceDays: 7, today: '2026-12-05', clockBack: false, ...o })
const fakeFetch = (status, body, seen = []) => async (url, options) => { seen.push({ url, options }); return { ok: status >= 200 && status < 300, status, statusText: 'x', json: async () => body } }

test('needsCode only when enforced and the copy is on Free', () => {
  assert.equal(needsCode(null), false)
  assert.equal(needsCode(st({ enforced: false, state: 'none', tier: 'free' })), false)
  for (const s of ['none', 'invalid', 'expired']) assert.equal(needsCode(st({ state: s, tier: 'free' })), true)
  for (const s of ['active', 'grace']) assert.equal(needsCode(st({ state: s, tier: 'premium' })), false)
  assert.equal(needsCode(st({ state: 'none', tier: 'premium', tierSource: 'trial' })), false)
})

test('code text is cleaned the way the server does it', () => {
  assert.equal(cleanCode(' KTW1-abc\n .def '), 'KTW1-abc.def')
  assert.ok(looksLikeCode('KTW1-abc_-9.def_-9'))
  assert.ok(!looksLikeCode('hello'))
  assert.ok(!looksLikeCode('KTW1-nodot'))
})

test('dayText has no time-zone shift and refuses bad text', () => {
  assert.match(dayText('2027-03-01', 'en-PH'), /2027/)
  assert.match(dayText('2027-03-01', 'en-PH'), /1/)
  assert.equal(dayText('soon'), '')
})

test('chip: hidden when not enforced; the days left always shown (good, warn at 14), trial days, Free, grace', () => {
  assert.equal(chipOf(st({ enforced: false })), null)
  assert.equal(chipOf(st()).tone, 'good')
  assert.deepEqual([chipOf(st()).text, chipOf(st()).n], ['{n} day(s) left', 100], 'the count is shown from the first day, not only near the end')
  assert.equal(chipOf(st({ daysLeft: REMIND_DAYS })).tone, 'warn')
  assert.equal(chipOf(st({ daysLeft: 0 })).text, 'Ends today')
  assert.equal(chipOf(st({ state: 'grace', daysLeft: -2 })).n, 5)
  const trial = chipOf(st({ state: 'none', daysLeft: null, tier: 'premium', tierSource: 'trial', trial: { state: 'active', daysLeft: 4 } }))
  assert.deepEqual([trial.text, trial.n, trial.tone], ['Trial: {n} day(s) left', 4, 'good'])
  for (const s of ['none', 'expired', 'invalid']) assert.deepEqual([chipOf(st({ state: s, tier: 'free', tierSource: 'none' })).text, chipOf(st({ state: s, tier: 'free', tierSource: 'none' })).tone], ['Free', 'dim'], 'Free, never "Read only"')
})

test('the countdown refreshes itself after midnight', () => {
  assert.match(read('components/useLicense.js'), /setTimeout\(\(\) => \{ refresh\(\); midnight\(\) \}/)
})

test('notice: from 14 days left and in grace, once per day when closed, never when not enforced', () => {
  assert.equal(noticeDue(st()), false)
  assert.equal(noticeDue(st({ daysLeft: 14 })), true)
  assert.equal(noticeDue(st({ daysLeft: 15 })), false)
  assert.equal(noticeDue(st({ state: 'grace', daysLeft: -1 })), true)
  assert.equal(noticeDue(st({ state: 'expired', daysLeft: -9 })), false, 'the chip and the page speak then')
  assert.equal(noticeDue(st({ enforced: false, daysLeft: 3 })), false)
  const s = st({ daysLeft: 3 })
  assert.equal(noticeDue(s, noticeKey(s)), false, 'closed today')
  assert.equal(noticeDue({ ...s, today: '2026-12-06' }, noticeKey(s)), true, 'back the next day')
  assert.equal(noticeText(st({ daysLeft: 0 })).n, 0)
  assert.equal(noticeText(st({ state: 'grace', daysLeft: -3 })).n, 4)
})

test('licenseStatus / licenseActivate call /api/license and carry the server words and code', async () => {
  const seen = []
  globalThis.fetch = fakeFetch(200, { state: 'none' }, seen)
  assert.equal((await licenseStatus()).state, 'none')
  assert.equal(seen[0].url, '/api/license')
  globalThis.fetch = fakeFetch(409, { error: 'This code ends on 2026-01-01.', code: 'not_newer' }, seen)
  await assert.rejects(() => licenseActivate('KTW1-a.b'), (e) => e instanceof LicenseError && e.code === 'not_newer' && e.status === 409 && /ends on/.test(e.message))
  assert.equal(seen[1].url, '/api/license/activate')
  assert.equal(JSON.parse(seen[1].options.body).code, 'KTW1-a.b')
  globalThis.fetch = async () => { throw new Error('down') }
  await assert.rejects(() => licenseStatus(), (e) => e.code === 'offline')
})

test('License page is a footer page with its own icon', () => {
  assert.ok(isPage('license'))
  assert.ok(FOOTER_PAGES.includes('license'))
  assert.match(read('components/Icons.jsx'), new RegExp(`^  ${PAGES.license.icon}: '`, 'm'))
})

test('every new text has a Filipino line and keeps its placeholders', () => {
  const files = ['pages/LicensePage.jsx', 'components/LicenseEntry.jsx', 'components/LicenseRequest.jsx', 'components/LicenseMove.jsx', 'components/LicenseRelease.jsx', 'components/LicenseScreen.jsx', 'components/LicenseNotice.jsx', 'components/AboutDialog.jsx']
  const lines = [...Object.keys(PAGES.license), 'License']
  for (const f of files) for (const m of read(f).matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)) if (/licen|code|renew|computer|Moving|Install|Send your|Paste the|Machine|Name on|Email|Copy|email|seller|activate|\.lic|Plan|Issued|Ends|Hide for/i.test(m[1])) lines.push(m[1])
  for (const k of ['Licensed', 'Ends today', '{n} day(s) left', 'License ended', 'Trial: {n} day(s) left', 'Free', 'Your Katuwang license is active.']) lines.push(k)
  for (const k of lines) if (typeof k === 'string' && k.length > 3 && !['label', 'title', 'subtitle', 'icon'].includes(k)) assert.ok(Object.hasOwn(FIL, k), `no Filipino for "${k}"`)
  for (const [k, v] of Object.entries(FIL)) for (const ph of k.match(/\{[a-z]+\}/g) || []) assert.ok(v.includes(ph), `"${k}" lost ${ph}`)
})

test('wiring: gate asks once after sign-in, app shows chip + notice + About line, a 402 says the server words', () => {
  const gate = read('AuthGate.jsx')
  assert.match(gate, /needsCode/)
  assert.match(gate, /status === 'in' && lic\.step === 'done'\) return <Workspace/)
  assert.match(gate, /\.catch\(\(\) => \{ if \(alive\) setLic\(\{ step: 'done' \}\) \}\)/, 'a failed read never blocks')
  const app = read('App.jsx')
  assert.match(app, /<LicenseChip/); assert.match(app, /<LicensePage/); assert.match(app, /license=\{license\}/)
  assert.match(read('pages/HomePage.jsx'), /<LicenseNotice/)
  assert.match(read('components/AboutDialog.jsx'), /Licensed to \{name\}/)
  assert.match(read('components/Sidebar.jsx'), /item\('license'/)
  const db = read('db/db.js')
  assert.match(db, /response\.status === 402/); assert.match(db, /katuwang:license-changed/)
})

// ---------------------------------------------------------------- devlock S1: the license request card
const MID = 'KTM-0A1B2-C3D4E-F5061-72839'

test('request card shows on Free, in the trial and on wrong_device; never on Premium or when not enforced', () => {
  assert.equal(showRequestCard(null), false)
  assert.equal(showRequestCard(st({ enforced: false, tier: 'free' })), false)
  assert.equal(showRequestCard(st({ tier: 'free', tierSource: 'none', state: 'none' })), true)
  assert.equal(showRequestCard(st({ tier: 'premium', tierSource: 'trial', state: 'none' })), true)
  assert.equal(showRequestCard(st({ tier: 'free', state: 'invalid', problem: 'wrong_device' })), true)
  assert.equal(showRequestCard(st({ tier: 'premium', tierSource: 'license', state: 'active', problem: '' })), false)
})

test('request text: the five lines the seller expects, name and email tidied', () => {
  const text = requestText({ name: '  Maria   Reyes ', email: ' maria@example.com ', machineId: MID, appVersion: '1.4.0' })
  assert.equal(text, `Katuwang license request\nName: Maria Reyes\nEmail: maria@example.com\nMachine ID: ${MID}\nApp version: 1.4.0`)
  assert.equal(cleanName(' a  b\n c '), 'a b c')
})

test('copy stays disabled until name and email are filled and the Machine ID was found', () => {
  const ok = { name: 'Maria', email: 'm@x.ph', machineId: MID }
  assert.equal(canCopyRequest(ok), true)
  assert.equal(canCopyRequest({ ...ok, name: '   ' }), false)
  assert.equal(canCopyRequest({ ...ok, email: '' }), false)
  assert.equal(canCopyRequest({ ...ok, email: 'maria@x' }), false)
  assert.equal(canCopyRequest({ ...ok, machineId: '' }), false)
  for (const good of ['a@b.co', ' a.b@c.ph ']) assert.ok(validEmail(good))
  for (const bad of ['', 'a', 'a@b', '@b.co', 'a b@c.co', 'a@@b.co']) assert.ok(!validEmail(bad), bad)
})

test('copyText uses the clipboard, then falls back to the older command, then reports failure', async () => {
  const wrote = []
  assert.equal(await copyText('hi', { navigator: { clipboard: { writeText: async (x) => { wrote.push(x) } } } }), true)
  assert.deepEqual(wrote, ['hi'])
  const made = []
  const box = { setAttribute() {}, style: {}, select() { made.push('select') }, value: '' }
  const doc = { createElement: () => box, body: { appendChild: () => made.push('add'), removeChild: () => made.push('remove') }, execCommand: (c) => { made.push(c); return true } }
  const blocked = { navigator: { clipboard: { writeText: async () => { throw new Error('blocked') } } }, document: doc }
  assert.equal(await copyText('hello', blocked), true)
  assert.equal(box.value, 'hello')
  assert.deepEqual(made, ['add', 'select', 'copy', 'remove'])
  assert.equal(await copyText('x', { navigator: {}, document: { ...doc, execCommand: () => false } }), false)
  assert.equal(await copyText('x', {}), false)
})

test('request calls: GET and PUT /api/license/request', async () => {
  const seen = []
  globalThis.fetch = fakeFetch(200, { machineId: MID, machineIdFound: true, name: '', email: '', appVersion: '1' }, seen)
  assert.equal((await licenseRequestGet()).machineId, MID)
  assert.equal(seen[0].url, '/api/license/request')
  await licenseRequestSave('Maria', 'm@x.ph')
  assert.equal(seen[1].options.method, 'PUT')
  assert.deepEqual(JSON.parse(seen[1].options.body), { name: 'Maria', email: 'm@x.ph' })
})

test('wiring: the request card sits above the code box on the License page and keeps Copy in the Filipino list', () => {
  const page = read('pages/LicensePage.jsx')
  assert.match(page, /<LicenseRequest \/>/)
  assert.ok(page.indexOf('<LicenseRequest') < page.indexOf('<LicenseEntry'), 'above the code box')
  assert.match(page, /showRequestCard\(st\)/)
  assert.match(page, /problem === 'wrong_device'/)
  const card = read('components/LicenseRequest.jsx')
  assert.match(card, /disabled=\{!ready\}/)
  assert.match(card, /readOnly/)
  assert.doesNotMatch(card, /type="password"/)
  assert.match(read('components/license.css'), /\.lic-mid/)
})

// ---------------------------------------------------------------- devlock S3: wrong-computer messages and "Moving to another computer?"
test('deviceProblem only for the two device problems on an enforced build', () => {
  assert.equal(deviceProblem(st({ problem: 'wrong_device' })), 'wrong_device')
  assert.equal(deviceProblem(st({ problem: 'unbound_code' })), 'unbound_code')
  for (const p of ['', 'malformed', 'bad_signature', undefined]) assert.equal(deviceProblem(st({ problem: p })), '')
  assert.equal(deviceProblem(st({ enforced: false, problem: 'wrong_device' })), '')
  assert.equal(deviceProblem(null), '')
})

test('device notice: plain words, due until closed for the day, back the next day', () => {
  const s = st({ state: 'invalid', tier: 'free', problem: 'wrong_device', licensee: null })
  assert.match(deviceNoticeText(s), /different computer/)
  assert.match(deviceNoticeText(st({ problem: 'unbound_code' })), /older version/)
  assert.equal(deviceNoticeText(st({ problem: '' })), '')
  assert.equal(deviceNoticeDue(s), true)
  assert.equal(deviceNoticeDue(s, deviceNoticeKey(s)), false)
  assert.equal(deviceNoticeDue({ ...s, today: '2026-12-06' }, deviceNoticeKey(s)), true)
  assert.equal(deviceNoticeDue(st({ problem: '' })), false)
  assert.equal(noticeDue(s), false, 'the expiry notice stays quiet: there is no licensee to count days for')
})

test('chip on a wrong-computer copy is Free, with its own title', () => {
  const c = chipOf(st({ state: 'invalid', tier: 'free', tierSource: 'none', problem: 'wrong_device', licensee: null, daysLeft: null }))
  assert.deepEqual([c.text, c.tone], ['Free', 'dim'])
  assert.match(c.title, /not for this computer/)
})

test('wiring: messages on the License page, Home notice and first-run screen; move help folds for a working license', () => {
  const page = read('pages/LicensePage.jsx')
  assert.match(page, /<LicenseMove open=\{!!devBad\} \/>/)
  assert.match(page, /st\.tierSource === 'license'/)
  assert.ok(page.indexOf('<LicenseMove') < page.indexOf('<LicenseEntry'), 'help above the code box')
  assert.match(read('components/LicenseNotice.jsx'), /deviceNoticeDue/)
  const first = read('components/LicenseScreen.jsx')
  assert.match(first, /\{dev && <LicenseRequest \/>\}/)
  assert.match(first, /deviceProblem\(license\)/)
  const move = read('components/LicenseMove.jsx')
  assert.match(move, /<details/); assert.match(move, /once each term/)
  assert.match(read('components/license.css'), /\.lic-move/)
})

// ---------------------------------------------------------------- devlock S5: the release file
test('release helpers: file name, parsing, and the two calls', async () => {
  assert.equal(releaseFileName('2026-12-06'), 'Katuwang-release-2026-12-06.json')
  assert.equal(releaseFileName('x/../y'), 'Katuwang-release-file.json')
  const good = { kind: RELEASE_KIND, usage: { trial: null, sheets: {} } }
  assert.deepEqual(parseRelease(JSON.stringify(good)), good)
  for (const bad of ['', 'nope', '[]', 'null', JSON.stringify({ kind: 'other', usage: {} }), JSON.stringify({ kind: RELEASE_KIND }), JSON.stringify({ kind: RELEASE_KIND, usage: 3 })]) assert.equal(parseRelease(bad), null)
  const seen = []
  globalThis.fetch = fakeFetch(200, { kind: RELEASE_KIND }, seen)
  await licenseReleaseGet()
  await licenseReleaseLoad(good)
  assert.deepEqual(seen.map((x) => [x.url, x.options.method]), [['/api/license/release', 'GET'], ['/api/license/release', 'POST']])
  assert.deepEqual(JSON.parse(seen[1].options.body), good)
})

test('wiring: the release buttons sit inside the move card and nothing in them opens a license', () => {
  assert.match(read('components/LicenseMove.jsx'), /<LicenseRelease \/>/)
  const rel = read('components/LicenseRelease.jsx')
  assert.match(rel, /licenseReleaseGet/); assert.match(rel, /licenseReleaseLoad/); assert.match(rel, /announceChange/)
  assert.doesNotMatch(rel, /licenseActivate/)
  assert.match(read('components/license.css'), /\.lic-release/)
})

test('devlock S8: the "moved" problem has its own words in both languages and is wired into the screens', () => {
  const moved = st({ state: 'invalid', tier: 'free', problem: 'moved', licensee: null })
  assert.equal(deviceProblem(moved), 'moved')
  assert.match(deviceNoticeText(moved), /moved to another computer/)
  assert.equal(deviceNoticeDue(moved, ''), true)
  for (const f of ['components/LicenseScreen.jsx', 'pages/LicensePage.jsx']) {
    const src = read(f)
    for (const m of src.matchAll(/t\('(This license was moved[^']*)'\)/g)) assert.ok(FIL[m[1]], `Filipino missing: ${m[1]}`)
  }
  assert.ok(FIL[deviceNoticeText(moved)], 'Filipino for the Home notice')
  assert.match(read('components/useLicense.js'), /licenseRevocationCheck\(\)/)
})
test('devlock S8: licenseRevocationCheck posts to the revocation route', async () => {
  const { licenseRevocationCheck } = await import('../lib/license.js')
  const seen = []
  const old = globalThis.fetch
  globalThis.fetch = fakeFetch(200, { result: 'same', changed: false }, seen)
  try { assert.deepEqual(await licenseRevocationCheck(), { result: 'same', changed: false }) } finally { globalThis.fetch = old }
  assert.match(seen[0].url, /\/api\/license\/revocation$/); assert.equal(seen[0].options.method, 'POST')
})
