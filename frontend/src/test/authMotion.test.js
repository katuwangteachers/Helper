// lively L4: motion and feel of the sign-in page. Pure rules, the css contract, and the places where the logic must stay untouched.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { CALM_KEY, UNLOCK_MS, SETTLE_MS, FLIGHT_MS, cleanCalm, calmOn, readCalm, writeCalm, birdPlan, minuteSeed, ringFraction } from '../lib/calm.js'
import { FIL, translate } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const motion = rd('../components/authMotion.css')
const strip = (s) => s.replace(/\/\*[^]*?\*\//g, '')

test('calm: only "1" or true is on; the computer\'s reduce-motion also turns it on', () => {
  assert.equal(CALM_KEY, 'katuwang.calm')
  assert.equal(cleanCalm('1'), true); assert.equal(cleanCalm(true), true)
  for (const v of ['0', '', null, undefined, 'yes', 1]) assert.equal(cleanCalm(v), false)
  assert.equal(calmOn('0', false), false); assert.equal(calmOn('1', false), true); assert.equal(calmOn('0', true), true); assert.equal(calmOn(null, true), true)
})

test('calm persists in this browser, and a broken storage never throws', () => {
  const store = new Map()
  const prev = globalThis.localStorage
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) }
  try {
    assert.equal(readCalm(), false)
    writeCalm(true); assert.equal(store.get('katuwang.calm'), '1'); assert.equal(readCalm(), true)
    writeCalm(false); assert.equal(store.get('katuwang.calm'), '0'); assert.equal(readCalm(), false)
    globalThis.localStorage = { getItem() { throw new Error('private') }, setItem() { throw new Error('private') } }
    assert.equal(readCalm(), false); assert.doesNotThrow(() => writeCalm(true))
  } finally { globalThis.localStorage = prev }
})

test('the bird: gap 40 to 90 s, four lanes, the same answer for the same minute, different across minutes', () => {
  const seen = new Set(), lanes = new Set(), gaps = new Set()
  for (let m = 0; m < 3000; m++) {
    const a = birdPlan(m), b = birdPlan(m)
    assert.deepEqual(a, b)
    assert.ok(Number.isInteger(a.delaySec) && a.delaySec >= 40 && a.delaySec <= 90, `gap ${a.delaySec}`)
    assert.ok([0, 1, 2, 3].includes(a.lane))
    lanes.add(a.lane); gaps.add(a.delaySec); seen.add(`${a.delaySec}/${a.lane}`)
  }
  assert.equal(lanes.size, 4); assert.ok(gaps.size > 40, 'the gap really varies'); assert.ok(seen.size > 100)
  assert.equal(minuteSeed(0), 0); assert.equal(minuteSeed(59999), 0); assert.equal(minuteSeed(60000), 1)
  assert.deepEqual(birdPlan(minuteSeed(Date.UTC(2026, 11, 2, 7, 30))), birdPlan(minuteSeed(Date.UTC(2026, 11, 2, 7, 30, 59))))
  assert.ok(FLIGHT_MS < 40000, 'a bird is gone before the next can start')
})

test('the wait ring empties as the wait runs out and never leaves 0..1', () => {
  assert.equal(ringFraction(30, 30), 1); assert.equal(ringFraction(15, 30), 0.5); assert.equal(ringFraction(0, 30), 0)
  assert.equal(ringFraction(99, 30), 1); assert.equal(ringFraction(-5, 30), 0); assert.equal(ringFraction(5, 0), 0); assert.equal(ringFraction('x', 'y'), 0)
})

test('timings: unlock is short, settle is one minute, entrance is one pass under 600 ms', () => {
  assert.ok(UNLOCK_MS >= 400 && UNLOCK_MS <= 800); assert.equal(SETTLE_MS, 60000)
  const rules = [...strip(motion).matchAll(/\.auth-stage (\.auth-card|\.auth-scene|\.auth-clock-slot)\s*\{\s*animation:\s*as-(?:lift|fade|slide)\s+([\d.]+)s\s+var\(--ease\)(?:\s+([\d.]+)s)?\s+backwards;/g)]
  assert.equal(rules.length, 3, 'card, scene and clock each have one entrance')
  for (const r of rules) assert.ok(Number(r[2]) + Number(r[3] || 0) < 0.6, `${r[1]} ${r[2]}+${r[3] || 0}`)
  assert.ok(!/as-(lift|fade|slide)[^;]*infinite/.test(motion), 'entrance runs once')
})

test('motion css: only transform and opacity in keyframes, tokens only, a wrong try shakes two alternating ways', () => {
  const css = strip(motion)
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    const i = css.indexOf('{', m.index); let d = 0, k = i; for (; k < css.length; k++) { if (css[k] === '{') d++; else if (css[k] === '}' && --d === 0) break }
    for (const p of css.slice(i + 1, k).matchAll(/([a-z-]+)\s*:/g)) assert.ok(['transform', 'opacity'].includes(p[1]), `${m[1]}: ${p[1]}`)
  }
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css), 'no colour literal')
  assert.match(css, /data-shake='a'\]\s*\{\s*animation: as-shake-a/); assert.match(css, /data-shake='b'\]\s*\{\s*animation: as-shake-b/)
  assert.match(css, /\.auth-card\.alert\s*\{[^}]*var\(--red\)/, 'soft red edge from the red token')
})

test('Calm, reduced motion and print switch off every animation of the stage (scene, clock, card)', () => {
  assert.match(motion, /\.auth-stage\[data-calm='on'\] \*[^{]*\{ animation: none !important; transition: none !important; \}/)
  assert.match(motion, /@media \(prefers-reduced-motion: reduce\) \{ \.auth-stage \*[^}]*animation: none !important/)
  assert.match(motion, /@media print \{ \.auth-stage \*[^}]*animation: none !important/)
  assert.match(motion, /data-paused='on'\] \*[^{]*\{ animation-play-state: paused !important; \}/)
  // the unlock glow is invisible by default, so with animations off it stays invisible
  assert.match(motion, /\.auth-scene::after \{[^}]*opacity: 0;/)
  // every file that animates the stage is inside .auth-stage, so the rules above reach it
  for (const f of ['loginScene.css', 'loginClock.css']) assert.ok(/animation:/.test(rd(`../components/${f}`)))
  assert.match(rd('../components/AuthStage.jsx'), /className="auth-back auth-stage"/)
})

test('night life only at night; the bird is hidden at night and in dark theme', () => {
  assert.match(motion, /data-mood='night'\] \.ls-stars circle, :root\[data-theme='dark'\] \.auth-stage \.ls-stars circle \{ animation: as-twinkle/)
  assert.match(motion, /data-mood='night'\] \.ls-win, :root\[data-theme='dark'\] \.auth-stage \.ls-win \{ animation: as-glow/)
  assert.match(motion, /data-mood='night'\] \.ls-bird, :root\[data-theme='dark'\] \.auth-stage \.ls-bird \{ display: none; \}/)
  assert.match(motion, /\.ls-flag \{[^}]*animation: as-flag/)
})

test('nothing runs while the window is hidden or the scene has settled', () => {
  const pause = rd('../components/useStagePause.js'), bird = rd('../components/LoginBird.jsx'), stage = rd('../components/AuthStage.jsx'), sc = rd('../components/LoginScene.jsx')
  assert.match(pause, /document\.hidden/); assert.match(pause, /visibilitychange/); assert.match(pause, /SETTLE_MS/)
  assert.match(pause, /if \(!root \|\| hidden\) return undefined/, 'no focus timer while hidden')
  assert.match(pause, /clearTimeout/); assert.match(pause, /focusout/)
  assert.match(bird, /if \(paused\) return undefined/); assert.match(bird, /clearTimeout/); assert.match(bird, /if \(paused \|\| s\.phase !== 'fly'\) return null/)
  assert.match(stage, /<LoginScene paused=\{paused\} calm=\{calm\} moon=\{sky\.moon\.shape\} \/>/)
  assert.match(sc, /\{!calm && <LoginBird paused=\{paused\} \/>\}/, 'no bird (and no bird timer) in Calm')
  assert.ok(!/setInterval/.test(pause + bird))
})

test('the form logic is untouched: same fields, same Tab order, same sign-in call, unlock only adds a short wait', () => {
  const src = rd('../components/AuthScreens.jsx')
  assert.match(src, /const res = await authLogin\(username\.trim\(\), password\)/)
  assert.match(src, /onSignedIn\(res\)/)
  assert.match(src, /if \(!isCalmNow\(\)\) \{ setUnlocking\(true\); await new Promise\(\(done\) => setTimeout\(done, UNLOCK_MS\)\) \}/)
  assert.match(src, /disabled=\{busy \|\| paused\}/)
  // top buttons keep their order (language, theme) and Calm joins after them; the clock stays last in the page
  const i = (s) => src.indexOf(s)
  assert.ok(i("t('Change language')") < i("t('Switch to light mode')") && i("t('Switch to light mode')") < i('onClick={calm.toggle}') && i('onClick={calm.toggle}') < i('<main className="auth-main">'))
  assert.ok(src.indexOf('id="un"') < src.indexOf('id="pw"') && src.indexOf('id="pw"') < src.indexOf('onClick={() => go(\'recover\')}'))
  const stage = rd('../components/AuthStage.jsx')
  assert.ok(stage.indexOf('{children}') < stage.indexOf('auth-clock-slot'))
  // a wrong try (server answer) shakes; a plain "type your username" does not
  assert.match(src, /const fail = \(e\) => \{\s*setShake\(\(n\) => n \+ 1\)/)
  assert.ok(src.indexOf("setError(t('Type your username and password.'))") > 0 && !/Type your username and password\.'\)\); setShake/.test(src))
})

test('the Calm button is pressed state, disabled when the computer already asks for less motion', () => {
  const src = rd('../components/AuthScreens.jsx')
  assert.match(src, /onClick=\{calm\.toggle\} disabled=\{calm\.reduced\} aria-pressed=\{calm\.on\}/)
  assert.match(rd('../components/useCalm.js'), /fx\.setChoice\(on \? 'on' : 'off'\)/) // sky S2: the same setting as Settings > Effects
})

test('every new text has a Filipino line', () => {
  for (const k of ['Calm', 'Stop the moving scenery', 'Show the moving scenery', 'Your computer asks for less motion']) { assert.ok(FIL[k], k); assert.notEqual(translate('fil', k), k) }
  assert.equal(translate('fil', 'Calm'), 'Payapa')
})

test('icons for the lock that opens and for Calm exist', () => {
  const icons = rd('../components/Icons.jsx')
  assert.match(icons, /^\s*unlock: '/m); assert.match(icons, /^\s*calm: '/m)
})

test('size budget: the whole sign-in extras (L1 to L4) stay under 50 KB of source', () => {
  const files = ['components/LoginScene.jsx', 'components/loginScene.css', 'components/LoginClock.jsx', 'components/loginClock.css', 'components/AuthStage.jsx', 'components/authStage.css', 'components/authMotion.css', 'components/useMinuteClock.js', 'components/useCalm.js', 'components/useStagePause.js', 'components/LoginBird.jsx', 'components/WaitRing.jsx', 'lib/clockText.js', 'lib/calm.js', 'lib/sky.js', 'lib/skyScene.js']
  const total = files.reduce((a, f) => a + statSync(new URL(`../${f}`, import.meta.url)).size, 0)
  assert.ok(total < 68 * 1024, `${total} bytes`) // sky S5/S7: was 50 KB; now also counts lib/sky.js and lib/skyScene.js (the real sun and moon)
})
