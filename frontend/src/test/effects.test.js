// sky S1: the Effects setting rules (Automatic / Always on / Off).
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EFFECTS_KEY, PROBE_KEY, cleanChoice, readChoice, writeChoice, effectsLevel, resolveEffects, readSpecs,
  needsProbe, isSlow, frameProbe, readProbe, writeProbe, clearProbe,
} from '../lib/effects.js'

const mem = (init = {}) => { const m = { ...init }; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v) }, removeItem: (k) => { delete m[k] }, m } }
const broken = { getItem() { throw new Error('private') }, setItem() { throw new Error('private') }, removeItem() { throw new Error('private') } }

test('cleanChoice keeps auto, on, off and turns anything else into auto', () => {
  for (const v of ['auto', 'on', 'off']) assert.equal(cleanChoice(v), v)
  for (const v of [undefined, null, '', '1', 'yes', 5]) assert.equal(cleanChoice(v), 'auto')
})

test('each rule alone turns Automatic off, with its own reason', () => {
  assert.deepEqual(effectsLevel({ reduced: true }), { level: 'off', reason: 'reduce-motion' })
  assert.deepEqual(effectsLevel({ saveData: true }), { level: 'off', reason: 'data-saver' })
  assert.deepEqual(effectsLevel({ memory: 2 }), { level: 'off', reason: 'low-memory' })
  assert.deepEqual(effectsLevel({ memory: 0.5 }), { level: 'off', reason: 'low-memory' })
  assert.deepEqual(effectsLevel({ cores: 2 }), { level: 'off', reason: 'few-cores' })
  assert.deepEqual(effectsLevel({ slow: true }), { level: 'off', reason: 'slow-screen' })
})

test('a capable computer, or one that says nothing, stays full', () => {
  assert.deepEqual(effectsLevel({ memory: 4, cores: 4, slow: false, reduced: false, saveData: false }), { level: 'full', reason: '' })
  assert.deepEqual(effectsLevel({ memory: 8, cores: 8 }), { level: 'full', reason: '' })
  assert.deepEqual(effectsLevel({}), { level: 'full', reason: '' })
  assert.deepEqual(effectsLevel(), { level: 'full', reason: '' })
  assert.equal(effectsLevel({ memory: undefined, cores: NaN, slow: undefined }).level, 'full') // missing values are skipped, never guessed
  assert.equal(effectsLevel({ memory: 0, cores: 0 }).level, 'full') // 0 means "unknown" in some browsers
})

test('when several rules apply the first in order wins (reduce motion, data saver, memory, cores, slow screen)', () => {
  assert.equal(effectsLevel({ reduced: true, memory: 1, slow: true }).reason, 'reduce-motion')
  assert.equal(effectsLevel({ saveData: true, memory: 1 }).reason, 'data-saver')
  assert.equal(effectsLevel({ memory: 1, cores: 1, slow: true }).reason, 'low-memory')
  assert.equal(effectsLevel({ cores: 1, slow: true }).reason, 'few-cores')
})

test('the person\'s choice: off always wins, on is full unless the computer asks for less motion, auto asks the specs', () => {
  assert.deepEqual(resolveEffects('off', { memory: 16 }), { level: 'off', reason: 'chosen', choice: 'off' })
  assert.deepEqual(resolveEffects('on', { memory: 1, cores: 1, slow: true }), { level: 'full', reason: '', choice: 'on' }) // Always on overrides Automatic
  assert.deepEqual(resolveEffects('on', { reduced: true }), { level: 'off', reason: 'reduce-motion', choice: 'on' })
  assert.deepEqual(resolveEffects('auto', { memory: 2 }), { level: 'off', reason: 'low-memory', choice: 'auto' })
  assert.deepEqual(resolveEffects('auto', { memory: 8 }), { level: 'full', reason: '', choice: 'auto' })
  assert.equal(resolveEffects('nonsense', {}).choice, 'auto')
})

test('the saved choice: default auto, round trip, bad values ignored', () => {
  const s = mem()
  assert.equal(readChoice(s), 'auto')
  for (const c of ['on', 'off', 'auto']) { writeChoice(c, s); assert.equal(readChoice(s), c) }
  s.setItem(EFFECTS_KEY, 'garbage'); assert.equal(readChoice(s), 'auto')
  writeChoice('garbage', s); assert.equal(s.m[EFFECTS_KEY], 'auto')
})

test('migration: the old sign-in Calm switch counts as Off until a new choice is saved', () => {
  assert.equal(readChoice(mem({ 'katuwang.calm': '1' })), 'off')
  assert.equal(readChoice(mem({ 'katuwang.calm': '0' })), 'auto')
  assert.equal(readChoice(mem({ 'katuwang.calm': '1', [EFFECTS_KEY]: 'on' })), 'on') // the new choice wins
})

test('storage that throws (private mode) never breaks anything', () => {
  assert.equal(readChoice(broken), 'auto')
  assert.doesNotThrow(() => writeChoice('off', broken))
  assert.equal(readProbe(broken), null)
  assert.doesNotThrow(() => writeProbe(50, broken))
  assert.doesNotThrow(() => clearProbe(broken))
})

test('readSpecs reads a browser-like object and skips what is missing', () => {
  const win = { matchMedia: () => ({ matches: true }) }
  assert.deepEqual(readSpecs(win, { connection: { saveData: true }, deviceMemory: 4, hardwareConcurrency: 8 }, { slow: false }), { reduced: true, saveData: true, memory: 4, cores: 8, slow: false })
  assert.deepEqual(readSpecs({}, {}), { reduced: false, saveData: false, memory: undefined, cores: undefined, slow: undefined })
  assert.deepEqual(readSpecs(null, null), { reduced: false, saveData: false, memory: undefined, cores: undefined, slow: undefined })
  assert.equal(readSpecs({ matchMedia: () => { throw new Error('x') } }, {}).reduced, false)
})

test('the speed check runs only for Automatic, only when nothing else decided, and only once', () => {
  assert.equal(needsProbe('auto', { memory: 8, cores: 8 }, null), true)
  assert.equal(needsProbe('auto', {}, null), true)
  assert.equal(needsProbe('on', {}, null), false)
  assert.equal(needsProbe('off', {}, null), false)
  assert.equal(needsProbe('auto', { memory: 1 }, null), false) // already decided
  assert.equal(needsProbe('auto', { reduced: true }, null), false)
  assert.equal(needsProbe('auto', { memory: 8 }, { slow: false }), false) // result saved
  assert.equal(needsProbe('auto', { memory: 8, slow: true }, { slow: true }), false)
})

test('isSlow: over 30 ms a frame is slow, 16 ms is fine, nothing measured is not slow', () => {
  assert.equal(isSlow(16.7), false); assert.equal(isSlow(30), false); assert.equal(isSlow(31), true); assert.equal(isSlow(120), true)
  assert.equal(isSlow(NaN), false); assert.equal(isSlow(undefined), false)
})

// a fake screen: each frame advances the fake clock by `ms`
const fakeScreen = (ms) => { let t = 1000; return { now: () => t, raf: (cb) => { t += ms; Promise.resolve().then(cb) } } }

test('frameProbe measures the average frame time', async () => {
  const a = fakeScreen(16); assert.equal(await frameProbe(a.raf, a.now), 16)
  const b = fakeScreen(50); assert.equal(await frameProbe(b.raf, b.now), 50)
})

test('frameProbe stops at the time limit on a very slow screen and gives a number', async () => {
  const s = fakeScreen(400)
  const avg = await frameProbe(s.raf, s.now)
  assert.equal(avg, 400)
  assert.equal(isSlow(avg), true)
})

test('frameProbe with no frames at all gives NaN, which is never slow', async () => {
  let t = 0
  const avg = await frameProbe((cb) => cb(), () => { const v = t; t += 5000; return v }, 30, 1500) // the limit is passed after the first frame
  assert.ok(Number.isNaN(avg)); assert.equal(isSlow(avg), false)
})

test('the saved speed result: written, read back, cleared', () => {
  const s = mem()
  assert.equal(readProbe(s), null)
  assert.deepEqual(writeProbe(45.4, s), { slow: true, ms: 45 }); assert.deepEqual(readProbe(s), { slow: true, ms: 45 })
  assert.deepEqual(writeProbe(16, s), { slow: false, ms: 16 })
  assert.deepEqual(writeProbe(NaN, s), { slow: false, ms: null })
  s.setItem(PROBE_KEY, 'not json'); assert.equal(readProbe(s), null)
  s.setItem(PROBE_KEY, '{"slow":"yes"}'); assert.equal(readProbe(s), null)
  writeProbe(60, s); clearProbe(s); assert.equal(readProbe(s), null)
})

// ---- sky S2/S3: the store, the css switch, the wiring ----
import { readFileSync } from 'node:fs'
import { createEffects } from '../lib/effectsStore.js'
import { effectsOff, prefersReducedMotion } from '../lib/motion.js'
import { FIL } from '../lib/lang.js'
const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

const fakeEnv = (o = {}) => {
  const doc = { documentElement: { dataset: {} }, hidden: false, addEventListener() {}, removeEventListener() {} }
  const mqs = []
  const win = { matchMedia: () => ({ matches: !!o.reduced, addEventListener: (_, f) => mqs.push(f) }) }
  const queue = []
  let t = 0
  const env = { win, doc, nav: o.nav ?? { deviceMemory: 8, hardwareConcurrency: 8 }, storage: mem(o.store), later: (f) => queue.push(f), raf: (cb) => { t += o.frameMs ?? 16; Promise.resolve().then(cb) }, now: () => t }
  return { env, doc, mqs, queue }
}
const settle = () => new Promise((r) => setTimeout(r, 5))

test('store: sets <html data-effects> from the choice, and tells listeners when it changes', () => {
  const { env, doc } = fakeEnv({ nav: { deviceMemory: 8, hardwareConcurrency: 8 } })
  const fx = createEffects(env); let n = 0; fx.subscribe(() => { n += 1 })
  fx.start(); assert.equal(doc.documentElement.dataset.effects, 'on'); assert.equal(fx.getSnapshot().choice, 'auto')
  fx.setChoice('off'); assert.equal(doc.documentElement.dataset.effects, 'off'); assert.equal(fx.getSnapshot().reason, 'chosen'); assert.ok(n >= 1)
  const snap = fx.getSnapshot(); fx.setChoice('off'); assert.equal(fx.getSnapshot(), snap) // unchanged = same object, so React does not re-render
  fx.setChoice('on'); assert.equal(doc.documentElement.dataset.effects, 'on')
})

test('store: Automatic turns effects off on a low-memory computer, Always on overrides it', () => {
  const { env, doc } = fakeEnv({ nav: { deviceMemory: 2, hardwareConcurrency: 8 } })
  const fx = createEffects(env); fx.start()
  assert.equal(doc.documentElement.dataset.effects, 'off'); assert.equal(fx.getSnapshot().reason, 'low-memory')
  fx.setChoice('on'); assert.equal(doc.documentElement.dataset.effects, 'on')
})

test('store: the computer asking for less motion wins, even over Always on, and a change is picked up', () => {
  const { env, doc } = fakeEnv({ reduced: true, store: { [EFFECTS_KEY]: 'on' } })
  const fx = createEffects(env); fx.start()
  assert.equal(doc.documentElement.dataset.effects, 'off'); assert.equal(fx.getSnapshot().reduced, true)
})

test('store: the speed check runs once after a delay, a slow screen turns Automatic off, and the result is kept', async () => {
  const { env, doc, queue } = fakeEnv({ frameMs: 60 })
  const fx = createEffects(env); fx.start()
  assert.equal(doc.documentElement.dataset.effects, 'on'); assert.equal(queue.length, 1) // waiting for the page to settle
  queue.shift()(); assert.equal(fx.getSnapshot().probing, true); await settle()
  assert.equal(fx.getSnapshot().probing, false); assert.equal(doc.documentElement.dataset.effects, 'off'); assert.equal(fx.getSnapshot().reason, 'slow-screen')
  assert.equal(readProbe(env.storage).slow, true)
  const again = createEffects(env); again.start(); assert.equal(queue.length, 0) // saved: no second check
  assert.equal(again.getSnapshot().reason, 'slow-screen')
})

test('store: a fast screen stays full; "Check again" measures again; no check when the choice is not Automatic', async () => {
  const a = fakeEnv({ frameMs: 16 }); const fx = createEffects(a.env); fx.start(); a.queue.shift()(); await settle()
  assert.equal(a.doc.documentElement.dataset.effects, 'on'); assert.equal(readProbe(a.env.storage).slow, false)
  fx.recheck(); assert.equal(readProbe(a.env.storage), null); assert.equal(a.queue.length, 1); a.queue.shift()(); await settle(); assert.equal(readProbe(a.env.storage).slow, false)
  const b = fakeEnv({ store: { [EFFECTS_KEY]: 'off' } }); createEffects(b.env).start(); assert.equal(b.queue.length, 0)
})

test('motion: prefersReducedMotion also answers for the Effects setting (reveal, count-up, typing, heartbeat, tab swap, theme swap all ask it)', () => {
  const had = globalThis.document
  globalThis.document = { documentElement: { dataset: { effects: 'off' } } }
  try { assert.equal(effectsOff(), true); assert.equal(prefersReducedMotion(), true) } finally { globalThis.document = had }
  globalThis.document = { documentElement: { dataset: { effects: 'on' } } }
  try { assert.equal(effectsOff(), false); assert.equal(prefersReducedMotion(), false) } finally { globalThis.document = had }
})

test('wiring: css switch, main.jsx start, Settings card, Calm button, Filipino lines', () => {
  const css = rd('../effects.css')
  assert.match(css, /:root\[data-effects='off'\] \*[^{]*\{[^}]*animation: none !important; transition: none !important/)
  assert.match(css, /prefers-reduced-motion/); assert.match(css, /@media print/)
  const main = rd('../main.jsx'); assert.match(main, /effects\.css/); assert.match(main, /effects\.start\(\)/)
  assert.match(rd('../pages/SettingsPage.jsx'), /<EffectsCard \/>/)
  const card = rd('../components/EffectsCard.jsx'); assert.match(card, /role="radiogroup"/); assert.match(card, /aria-checked/); assert.match(card, /setChoice\(v\)/); assert.match(card, /aria-live="polite"/)
  const need = ['Effects and animation', 'Automatic', 'Always on', 'Off', 'On', 'Automatic chose', 'Check again', 'Checking this computer...', 'You turned effects off.', 'Data Saver is on.', 'This computer has little memory.', 'This computer has few processor cores.', 'The screen was slow in a quick test.', 'Your computer asks for less motion']
  for (const k of need) assert.ok(FIL[k], k)
  for (const m of card.matchAll(/t\('([^']+)'\)/g)) assert.ok(FIL[m[1]], m[1])
  assert.ok(FIL['The moving scenery, cards that slide in and numbers that roll up. Turn them off on a slow or old computer. Automatic looks at this computer and decides.'])
})
