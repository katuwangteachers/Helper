// lively L6: hide the sign-in card to see the whole scene; a button brings it back with a lively reveal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FIL, translate } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const src = rd('../components/AuthScreens.jsx'), css = rd('../components/cardToggle.css'), motion = rd('../components/authMotion.css'), icons = rd('../components/Icons.jsx')
const code = css.replace(/\/\*[^]*?\*\//g, '')

test('both new texts have a Filipino line', () => {
  for (const k of ['Hide sign-in', 'Show sign-in']) { assert.ok(FIL[k], k); assert.notEqual(translate('fil', k), k) }
})

test('the frame keeps the card mounted (nothing typed is lost) and starts shown', () => {
  assert.match(src, /const \[hidden, setHidden\] = useState\(false\)/)
  assert.match(src, /data-card=\{hidden \? 'hidden' : 'shown'\}/)
  assert.ok(src.indexOf('className={`auth-card') > src.indexOf('className={`auth-deck') && src.indexOf('<WelcomeStrip />') < src.indexOf('</main>'))
  assert.match(src, /data-shake=\{shake \? \(shake % 2 \? 'a' : 'b'\) : undefined\}/, 'the shake still lives on the card itself')
})

test('hide: a close icon in the card corner and a click outside; back: the one round bottom button (no top-bar button any more)', () => {
  const i = (x) => src.indexOf(x)
  assert.ok(!/setHidden\(\(h\) => !h\)/.test(src), 'the top-bar toggle is gone')
  assert.ok(i('onClick={calm.toggle}') < i('<main className="auth-main">') && !/name=\{hidden \? 'lock' : 'eyeOff'\}/.test(src))
  assert.match(src, /className="icon-btn auth-close" onClick=\{\(\) => setHidden\(true\)\}[^>]*aria-label=\{t\('Hide sign-in'\)\}/)
  assert.match(src, /<Icon name="close"/)
  assert.ok(i('{children}') < i('className="icon-btn auth-close"') && i('className="icon-btn auth-close"') < i('<WelcomeStrip />'), 'the close icon is last in the card, so the Tab order of the form is unchanged')
  assert.match(src, /<button type="button" className="auth-reopen" data-on=\{hidden \? 'on' : 'off'\} onClick=\{\(\) => setHidden\(false\)\}>/)
  assert.ok(i('</main>') < i('className="auth-reopen"'), 'the bottom button comes after the card in page order')
})

test('a click or tap outside hides the card, but not on the card, the top buttons or the Show button; the listener exists only while shown', () => {
  assert.match(src, /if \(hidden\) return undefined\s*\n\s*const away = /)
  assert.match(src, /closest\('\.auth-deck, \.auth-top, \.auth-reopen'\)/)
  assert.match(src, /addEventListener\('pointerdown', away\)/); assert.match(src, /removeEventListener\('pointerdown', away\)/)
  assert.match(code, /\.auth-close \{[^}]*position: absolute; top: 10px; right: 10px;/); assert.match(code, /\.auth-card \{ position: relative; \}/)
})

test('after showing the card again the cursor goes to the first box, but not on first load', () => {
  assert.match(src, /if \(!mounted\.current\) \{ mounted\.current = true; return \}/)
  assert.match(src, /if \(!hidden\) deck\.current\?\.querySelector\('input:not\(\[disabled\]\)'\)\?\.focus\(\{ preventScroll: true \}\)/)
})

test('hidden means out of the Tab order: visibility hidden, switched after the exit; shown at once on the way back', () => {
  assert.match(code, /\.auth-deck\[data-card='hidden'\] \{[^}]*visibility: hidden;[^}]*visibility 0s linear \.35s/)
  assert.match(code, /\.auth-deck \{[^}]*visibility: visible;[^}]*visibility 0s;/)
  assert.match(code, /\.auth-reopen \{[^}]*visibility: hidden/); assert.match(code, /\.auth-reopen\[data-on='on'\] \{[^}]*visibility: visible/)
})

test('motion is cheap and short: transitions only, on transform/opacity/visibility; reveal under 600 ms; exit under 400 ms', () => {
  assert.ok(!/animation|@keyframes/.test(code), 'transitions only')
  for (const m of code.matchAll(/transition:\s*([^;]+);/g)) for (const part of m[1].split(/,(?![^(]*\))/)) assert.match(part.trim(), /^(none$|(transform|opacity|visibility)\s)/, part)
  assert.ok(Number('0.' + /\.auth-deck \{[^}]*transition: transform \.(\d+)s/.exec(code)[1]) < 0.6, 'reveal under 600 ms')
  assert.ok(Number('0.' + /\.auth-deck\[data-card='hidden'\] \{[^}]*transition: transform \.(\d+)s/.exec(code)[1]) < 0.4, 'exit under 400 ms')
})

test('the reveal has a small overshoot and the card comes up from the button (grows from the bottom centre)', () => {
  const m = /\.auth-deck \{[^}]*cubic-bezier\(([^)]+)\)/.exec(code); assert.ok(m)
  assert.ok(Number(m[1].split(',')[1]) > 1, 'a second value above 1 lets the card pass its place and settle back')
  assert.match(code, /\.auth-deck \{[^}]*transform-origin: 50% 100%/)
  assert.match(code, /\.auth-deck\[data-card='hidden'\] \{[^}]*translateY\(26vh\) scale\(\.72\)/)
  assert.match(code, /\.auth-deck \.auth-welcome \{[^}]*transition: opacity \.35s ease-out \.2s/, 'the pill follows a moment later')
})

test('the deck is as wide as the card (440, 540 for wide) so the layout does not move', () => {
  const auth = rd('../components/authScreens.css')
  assert.match(auth, /\.auth-card \{ width: min\(440px, 100%\)/); assert.match(auth, /\.auth-card\.wide \{ width: min\(540px, 100%\)/)
  assert.match(code, /\.auth-deck \{ width: min\(440px, 100%\)/); assert.match(code, /\.auth-deck\.wide \{ width: min\(540px, 100%\)/)
})

test('Calm, reduce-motion and print: the stage kills every transition inside it, and both parts sit inside the stage; the buttons are not printed', () => {
  assert.match(motion, /\.auth-stage\[data-calm='on'\] \*[^{]*\{ animation: none !important; transition: none !important; \}/)
  assert.match(motion, /prefers-reduced-motion: reduce\) \{ \.auth-stage \*[^}]*transition: none !important/)
  assert.match(rd('../components/AuthStage.jsx'), /<StageNow\.Provider value=\{now\}>\{children\}<\/StageNow\.Provider>/)
  assert.match(code, /@media print \{ \.auth-reopen, \.auth-close \{ display: none; \} \}/)
})

test('tokens only, no colour literal; the bottom button reads on the card surface', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(code))
  assert.match(code, /\.auth-reopen \{[^}]*color: var\(--ink\)[^}]*background: var\(--surface\)/)
})
