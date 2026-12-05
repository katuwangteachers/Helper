// plan "license" S5/S6: the helpers, the Filipino lines and the wiring of the License screens.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { licenseStatus, licenseActivate, LicenseError, needsCode, cleanCode, looksLikeCode, dayText, chipOf, noticeDue, noticeKey, noticeText, REMIND_DAYS } from '../lib/license.js'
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
  const files = ['pages/LicensePage.jsx', 'components/LicenseEntry.jsx', 'components/LicenseScreen.jsx', 'components/LicenseNotice.jsx', 'components/AboutDialog.jsx']
  const lines = [...Object.keys(PAGES.license), 'License']
  for (const f of files) for (const m of read(f).matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)) if (/licen|code|renew|activate|\.lic|Plan|Issued|Ends|Hide for/i.test(m[1])) lines.push(m[1])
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
