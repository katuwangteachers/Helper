// avatar A5: when Dong speaks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COOLDOWN_MS, initQueue, lookFor, reduceQueue, sticky, typeOf, waitMs } from '../lib/dongQueue.js'
import { cleanHidden, dayKey } from '../lib/dongStore.js'

const today = '2026-12-05'
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const say = (s, kind, vars = { n: 3, test: 'Quiz' }, more = {}) => reduceQueue(s, { type: 'say', today, item: { kind, vars, ...more } })
const show = (s, now = 0, blocked = false) => reduceQueue(s, { type: 'show', now, today, blocked })
const end = (s, type = 'close') => reduceQueue(s, { type, id: s.current.id, today })

test('one popup at a time, warnings first, then notices, successes and hellos', () => {
  let s = initQueue()
  for (const k of ['hello.morning', 'success.saved', 'notice.sheets', 'warn.license']) s = say(s, k)
  const order = []
  let now = 0
  while (s.waiting.length) { s = show(s, now); order.push(s.current.kind); assert.equal(show(s, now), s); s = end(s); now += COOLDOWN_MS }
  assert.deepEqual(order, ['warn.license', 'notice.sheets', 'success.saved', 'hello.morning'])
})

test('notices and hellos wait 10 minutes between them; warnings, errors and successes do not', () => {
  let s = end(show(say(initQueue(), 'hello.click'), 1000))
  s = say(s, 'notice.sheets')
  assert.equal(show(s, 2000).current, null)
  assert.equal(waitMs(s, 2000), COOLDOWN_MS - 1000)
  for (const k of ['warn.license', 'error', 'success.saved']) assert.equal(show(say(s, k), 2000).current.kind, k)
  assert.equal(show(s, 1000 + COOLDOWN_MS).current.kind, 'notice.sheets')
  assert.equal(waitMs(initQueue(), 0), null)
})

test('the same subject is never queued twice, and takes the newer number', () => {
  let s = say(say(initQueue(), 'notice.sheets', { n: 3 }), 'notice.sheets', { n: 5 })
  assert.equal(s.waiting.length, 1)
  s = say(show(s), 'notice.sheets', { n: 2 })
  assert.equal(s.waiting.length, 0)
  assert.equal(s.current.vars.n, 2)
})

test('"Later" hides a notice or warning for today only; errors and successes can come back', () => {
  let s = end(show(say(initQueue(), 'warn.license')), 'later')
  assert.equal(s.hidden['warn.license'], today)
  assert.equal(say(s, 'warn.license'), s)
  assert.equal(reduceQueue(s, { type: 'say', today: '2026-12-06', item: { kind: 'warn.license', vars: { n: 3 } } }).waiting.length, 1)
  for (const k of ['error', 'success.saved']) assert.deepEqual(end(show(say(initQueue(), k)), 'later').hidden, {})
  assert.deepEqual(end(show(say(initQueue(), 'notice.sheets'))).hidden, {})
})

test('"once" means once a day, from the moment it shows', () => {
  let s = say(initQueue(), 'hello.morning', {}, { key: 'greeting', once: true })
  assert.deepEqual(s.hidden, {})
  s = show(s)
  assert.equal(s.hidden.greeting, today)
  assert.equal(say(end(s), 'hello.morning', {}, { key: 'greeting', once: true }).waiting.length, 0)
})

test('modes: On shows all, Only important shows warnings and sheets to check, Off shows nothing', () => {
  const kinds = ['hello.morning', 'success.saved', 'notice.backupNone', 'notice.sheets', 'warn.license', 'error']
  const taken = (mode) => kinds.reduce((s, k) => say(s, k), initQueue({ mode })).waiting.map((x) => x.kind)
  assert.deepEqual(taken('on'), kinds)
  assert.deepEqual(taken('important'), ['notice.sheets', 'warn.license', 'error'])
  assert.deepEqual(taken('off'), [])
  const off = reduceQueue(show(kinds.reduce((s, k) => say(s, k), initQueue())), { type: 'mode', mode: 'off' })
  assert.equal(off.current, null)
  assert.equal(off.waiting.length, 0)
})

test('nothing new shows while the screen is busy, and unknown or incomplete lines are ignored', () => {
  const s = say(initQueue(), 'warn.license')
  assert.equal(show(s, 0, true), s)
  for (const k of ['nope', 'progress.start', 'busy']) assert.equal(typeOf(k), null)
  assert.equal(say(initQueue(), 'progress.start').waiting.length, 0)
  assert.equal(say(initQueue(), 'notice.sheets', {}).waiting.length, 0)
})

test('how Dong stands, and which popups wait for an answer', () => {
  assert.deepEqual(lookFor('notice.sheets', true), { mood: 'point', tail: 'right' })
  assert.deepEqual(lookFor('warn.license', true), { mood: 'worry', tail: 'down' })
  assert.deepEqual(lookFor('success.export', true), { mood: 'happy', tail: 'down' })
  assert.deepEqual(lookFor('hello.morning', false), { mood: 'hello', tail: 'down' })
  assert.deepEqual(['notice.sheets', 'error', 'success.saved', 'hello.click'].map(sticky), [true, true, false, false])
})

test('only today is remembered, and broken storage is ignored', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
  assert.deepEqual(cleanHidden(JSON.stringify({ a: today, b: '2026-12-04' }), today), { a: today })
  for (const bad of ['{oops', null, '5']) assert.deepEqual(cleanHidden(bad, today), {})
})

test('the host stays away from pop-ups and scans, sits below dialogs, and is not printed', () => {
  assert.match(read('components/DongHost.jsx'), /BUSY_SCREEN = '\[aria-modal="true"\], \.check-progress, \.picker-stage'/)
  assert.match(read('pages/CheckPage.jsx'), /className="check-progress"/)
  assert.ok(!read('components/DongHost.jsx').includes('autoFocus'))
  const css = read('components/dongHost.css')
  assert.match(css, /z-index: 15/)
  assert.match(css, /\.dong-host \.dong \{ pointer-events: none; \}/)
  assert.match(css, /@media print \{ \.dong-host \{ display: none; \} \}/)
  assert.match(read('App.jsx'), /<DongHost onGo=\{go\} \/>/)
})
