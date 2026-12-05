// C9 (items 9 and 10): no dark patterns on the license screens, and the price list with the money rules is shown before payment.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIL } from '../lib/lang.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')
const SCREENS = ['components/LicenseNotice.jsx', 'components/LicensePlans.jsx', 'components/LicenseScreen.jsx', 'components/LockedFeature.jsx', 'components/LicenseChip.jsx', 'pages/LicensePage.jsx', 'components/LicenseEntry.jsx']

test('no pressure wording on any license screen', () => {
  const bad = /hurry|last chance|only \d+ left|limited time|don't miss|act now|expires in \d+ (hours|minutes)|countdown|you will lose|you'll lose|everyone else/i
  for (const f of SCREENS) assert.doesNotMatch(read(f), bad, f)
})

test('nothing renews or charges by itself: no card, e-wallet or recurring code in the app', () => {
  for (const f of SCREENS) assert.doesNotMatch(read(f), /autoRenew|auto-renew|recurring|cardNumber|stripe|paymongo|checkout/i, f)
  assert.doesNotMatch(read('components/LicenseNotice.jsx'), /setInterval/, 'the notice is not a ticking timer')
})

test('the home notice has "Renew" and "Not now" as two real buttons of the same kind, and no icon-only way out', () => {
  const s = read('components/LicenseNotice.jsx')
  assert.match(s, /className="btn"[^\n]*\{t\('Renew'\)\}/)
  assert.match(s, /className="btn secondary"[^\n]*\{t\('Not now'\)\}/)
  assert.doesNotMatch(s, /icon-btn/)
})

test('"Continue with Free" on the first-run screen is a full button, and no page is locked behind a code', () => {
  assert.match(read('components/LicenseScreen.jsx'), /className="btn secondary" onClick=\{onDone\}>\{t\('Continue with Free'\)/)
  assert.match(read('components/LockedFeature.jsx'), /onGo\('license'\)/)
})

test('the License page shows the price list and the money rules before the calculator', () => {
  const page = read('pages/LicensePage.jsx')
  assert.ok(page.indexOf('<PriceTable') > 0 && page.indexOf('<PriceTable') < page.indexOf('<PriceCalculator'))
  const s = read('components/LicensePlans.jsx')
  assert.match(s, /licensePrice\(a, b\)/, 'prices come from the server, never typed into the screen')
  assert.doesNotMatch(s.slice(s.indexOf('export function PriceTable'), s.indexOf('export function PriceCalculator')), /PHP \d|₱/)
  for (const w of ['No automatic renewal', 'no VAT', 'you pay that fee', 'keeps its price']) assert.ok(s.includes(w), w)
})

test('every new text has a Filipino line and keeps its placeholders', () => {
  const s = read('components/LicensePlans.jsx')
  const part = s.slice(s.indexOf('const PRICE_ROWS'), s.indexOf('export function PriceCalculator'))
  const keys = [...part.matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)].map((m) => m[1])
  for (const m of part.matchAll(/\[\d, \d, '([^']+)'\]/g)) keys.push(m[1])
  keys.push('Work out your total', 'Not now')
  assert.ok(keys.length >= 12)
  for (const k of keys) { assert.ok(Object.hasOwn(FIL, k), `no Filipino for "${k}"`); for (const ph of k.match(/\{[a-z]+\}/g) || []) assert.ok(FIL[k].includes(ph), k) }
})
