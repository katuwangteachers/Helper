// accounts A3: the sign-in helpers, the Filipino lines for every sign-in text, and the screens' wiring.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  AuthError, authLogin, authMe, authSetup, usernameProblem, passwordProblem, hintProblem, passwordChecks,
  groupCode, recoveryRaw, formatWait, idleAction, MAX_HINT, MIN_PASSWORD,
} from '../lib/auth.js'
import { FIL, translate } from '../lib/lang.js'
import { PAGES, FOOTER_PAGES, isPage } from '../nav.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')

const fakeFetch = (status, body, seen = []) => async (url, options) => {
  seen.push({ url, options })
  return { ok: status >= 200 && status < 300, status, statusText: 'x', json: async () => body }
}

test('usernameProblem follows the server rules', () => {
  assert.equal(usernameProblem('maria.cruz'), null)
  assert.ok(usernameProblem('ab'))
  assert.ok(usernameProblem('has space'))
  assert.ok(usernameProblem('a'.repeat(41)))
  assert.ok(usernameProblem('Katuwang'), 'the factory name is not allowed, any case')
  assert.ok(usernameProblem("x'; DROP TABLE account;--"))
})

test('passwordProblem follows the server rules', () => {
  assert.equal(passwordProblem('blue-heron-42', 'maria'), null)
  assert.ok(passwordProblem('short1', 'maria'))
  assert.ok(passwordProblem('x'.repeat(129), 'maria'))
  assert.ok(passwordProblem('KATUWANG', 'maria'), 'factory password, any case')
  assert.ok(passwordProblem('Maria.Cruz', 'maria.cruz'), 'the username')
  assert.ok(passwordProblem('password', 'maria'))
  assert.ok(passwordProblem('abababab', 'maria'), 'fewer than 3 different characters')
  assert.equal(passwordProblem('a'.repeat(MIN_PASSWORD - 1), ''), 'Use 8 to 128 characters for the password.')
})

test('hintProblem refuses a hint that gives the password or the username away', () => {
  assert.equal(hintProblem('', 'blue-heron-42', 'maria'), null)
  assert.equal(hintProblem('my favourite bird', 'blue-heron-42', 'maria'), null)
  assert.ok(hintProblem('it is Blue-Heron-42', 'blue-heron-42', 'maria'))
  assert.ok(hintProblem('same as MARIA', 'blue-heron-42', 'maria'))
  assert.ok(hintProblem('x'.repeat(MAX_HINT + 1), 'p', 'u'))
  assert.equal(hintProblem('x'.repeat(MAX_HINT), 'blue-heron-42', 'maria'), null)
})

test('passwordChecks: both rules turn green only when met', () => {
  const [len, easy] = passwordChecks('blue-heron-42', 'maria')
  assert.ok(len.ok && easy.ok)
  const bad = passwordChecks('katuwang', 'maria')
  assert.ok(bad[0].ok && !bad[1].ok)
  assert.ok(!passwordChecks('abc', 'maria')[0].ok)
  assert.ok(passwordChecks('', 'maria').every((c) => !c.ok))
})

test('recovery code: any typing becomes four groups, letters and numbers only', () => {
  assert.equal(groupCode('abcd efgh-ijkl mnop'), 'ABCD-EFGH-IJKL-MNOP')
  assert.equal(groupCode('ABCDEFGHIJKLMNOP'), 'ABCD-EFGH-IJKL-MNOP')
  assert.equal(groupCode('ab'), 'AB')
  assert.equal(groupCode(''), '')
  assert.equal(recoveryRaw('ab-cd_ef'), 'ABCDEF')
  assert.equal(groupCode(null), '')
})

test('formatWait', () => {
  assert.equal(formatWait(30), '30 s')
  assert.equal(formatWait(60), '1 min')
  assert.equal(formatWait(65), '1 min 5 s')
  assert.equal(formatWait(0.2), '1 s')
  assert.equal(formatWait(-5), '0 s')
  assert.equal(formatWait('x'), '0 s')
})

test('idleAction: lock after the limit, beat once a minute while working, otherwise nothing', () => {
  const t0 = 1_000_000
  const min = 60_000
  assert.equal(idleAction({ now: t0 + 30 * min, lastUse: t0, lastBeat: t0, idleMinutes: 30 }), 'lock')
  assert.equal(idleAction({ now: t0 + 29 * min, lastUse: t0, lastBeat: t0, idleMinutes: 30 }), 'none')
  assert.equal(idleAction({ now: t0 + 5 * min, lastUse: t0 + 5 * min - 1000, lastBeat: t0, idleMinutes: 30 }), 'beat')
  assert.equal(idleAction({ now: t0 + 5 * min, lastUse: t0 + 5 * min - 1000, lastBeat: t0 + 5 * min - 1000, idleMinutes: 30 }), 'none')
  assert.equal(idleAction({ now: t0 + 31 * min, lastUse: t0, lastBeat: t0, idleMinutes: 0 }), 'lock', 'a missing setting means 30 minutes')
  assert.equal(idleAction({ now: t0 + 10 * min, lastUse: t0, lastBeat: t0, idleMinutes: 10 }), 'lock')
})

test('authLogin: sends JSON with the cookie, keeps hint and retryAfter on a refusal', async () => {
  const seen = []
  globalThis.fetch = fakeFetch(401, { error: 'Wrong username or password.', code: 'wrong_credentials', hint: 'my bird', retryAfter: 30 }, seen)
  await assert.rejects(authLogin('maria', 'x'), (e) => {
    assert.ok(e instanceof AuthError)
    assert.equal(e.status, 401)
    assert.equal(e.code, 'wrong_credentials')
    assert.equal(e.hint, 'my bird')
    assert.equal(e.retryAfter, 30)
    assert.equal(e.message, 'Wrong username or password.')
    return true
  })
  assert.equal(seen[0].url, '/api/auth/login')
  assert.equal(seen[0].options.method, 'POST')
  assert.equal(seen[0].options.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(seen[0].options.body), { username: 'maria', password: 'x' })
})

test('authMe and authSetup: GET without a body; the setup body goes as it is', async () => {
  const seen = []
  globalThis.fetch = fakeFetch(200, { signedIn: false }, seen)
  assert.deepEqual(await authMe(), { signedIn: false })
  assert.equal(seen[0].options.method, 'GET')
  assert.equal(seen[0].options.body, undefined)
  await authSetup({ password: 'p', passwordAgain: 'p', hint: '' })
  assert.equal(seen[1].url, '/api/auth/setup')
  assert.equal(JSON.parse(seen[1].options.body).passwordAgain, 'p')
})

test('a server that cannot be reached, or answers without JSON, still gives a readable AuthError', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(authMe(), (e) => e instanceof AuthError && e.code === 'offline' && /Cannot reach/.test(e.message))
  globalThis.fetch = async () => ({ ok: false, status: 502, statusText: 'Bad Gateway', json: async () => { throw new Error('no json') } })
  await assert.rejects(authMe(), (e) => e instanceof AuthError && e.status === 502 && e.message === 'Bad Gateway')
})

// Every text the sign-in screens show has a Filipino line (the app is bilingual).
test('every sign-in text has a Filipino line', () => {
  const need = new Set()
  for (const f of ['components/AuthScreens.jsx', 'AuthGate.jsx', 'pages/AccountPage.jsx']) {
    const src = read(f)
    for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)) need.add(m[1].replace(/\\'/g, "'"))
    for (const m of src.matchAll(/\)\('((?:[^'\\]|\\.)*)'\)/g)) need.add(m[1]) // makeT(lang)('...')
    for (const m of src.matchAll(/\? '([^']+)' : null/g)) need.add(m[1])
  }
  const auth = read('lib/auth.js')
  for (const m of auth.matchAll(/'((?:Use|Choose|That|The hint|The two|Cannot|Something|Type)[^']*)'/g)) need.add(m[1])
  need.add('Use 8 to 128 characters for the password.')
  for (const c of passwordChecks('a', '')) need.add(c.text)
  need.add(PAGES.account.label); need.add(PAGES.account.title); need.add(PAGES.account.subtitle)
  // the sentences the server sends (backend/app/auth.py)
  for (const s of [
    'Wrong username or password.', 'That recovery code is not right.', 'The current password is not right.',
    'Too many wrong tries. Wait a little, then try again.', 'The School ID and school name do not match what is saved.',
    'There is no school profile saved yet, so the reset cannot be checked.', 'Do this on the computer where Katuwang is installed.',
    'Setup is already done.', 'Finish the first-time setup first.', 'Sign in with the factory login first.', 'Sign in first.',
    'This request came from another site.', 'Open Katuwang with its address, for example http://127.0.0.1:5000.',
  ]) need.add(s)
  const missing = [...need].filter((s) => !Object.hasOwn(FIL, s) && translate('fil', s) === s)
  assert.deepEqual(missing, [])
  assert.ok(need.size > 60)
})

test('placeholders survive translation: {n}, {name}, {time}', () => {
  for (const [k, v] of Object.entries(FIL)) {
    for (const ph of k.match(/\{[a-z]+\}/g) || []) assert.ok(v.includes(ph), `"${k}" lost ${ph} in Filipino`)
  }
})

test('the Account page is in the menu footer and is a real page', () => {
  assert.ok(isPage('account'))
  assert.ok(FOOTER_PAGES.includes('account'))
  assert.equal(PAGES.account.icon, 'user')
})

test('wiring: main.jsx starts at the gate; the gate shows the app only when signed in; db.js reports a 401', () => {
  assert.match(read('main.jsx'), /AuthGate/)
  assert.doesNotMatch(read('main.jsx'), /import App /)
  const gate = read('AuthGate.jsx')
  assert.match(gate, /status === 'in' && lic\.step === 'done'\) return <Workspace/) // license S5: the first-run license screen may come between sign-in and the app
  assert.match(gate, /authLogout/)
  assert.match(read('App.jsx'), /export function Workspace/)
  assert.match(read('db/db.js'), /response\.status === 401/)
  assert.match(read('db/db.js'), /katuwang:signed-out/)
})

test('no screen prints the password or the code to the console or stores them in the browser', () => {
  for (const f of ['components/AuthScreens.jsx', 'AuthGate.jsx', 'pages/AccountPage.jsx', 'lib/auth.js']) {
    const src = read(f)
    assert.doesNotMatch(src, /console\.(log|info|debug)/, f)
    assert.doesNotMatch(src, /sessionStorage|indexedDB/, f)
  }
  // the only things kept in the browser are per-device choices: language, theme, side panel, page and report tab (A8c)
  const auth = read('lib/auth.js')
  assert.deepEqual([...auth.matchAll(/localStorage\?\.(?:get|set)Item\(PREF\[name\]/g)].length, 2)
  assert.doesNotMatch(read('components/AuthScreens.jsx') + read('pages/AccountPage.jsx') + read('AuthGate.jsx'), /localStorage/)
})

test('the print rule hides everything but the recovery sheet', () => {
  const css = read('components/authScreens.css')
  assert.match(css, /body\.print-code #root \{ visibility: hidden/)
  assert.match(css, /body\.print-code \.rc-sheet \{ display: block; visibility: visible/)
  assert.match(css, /\.rc-sheet \{ display: none/)
})

test('the new look uses tokens only: no gradient, no glow, no hard-coded colour (the print sheet is black on white)', () => {
  const css = read('components/authScreens.css').replace(/@media print[\s\S]*$/, '')
  assert.doesNotMatch(css, /gradient|blur\(|#[0-9a-fA-F]{3,6}\b/)
})
