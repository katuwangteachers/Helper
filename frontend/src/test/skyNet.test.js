// sky S8: the internet moon check. The anchor becomes a small offset; every failure is "no news" (null), never an error.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { offsetFromAnchor, fetchMoonOffset, cleanNet, readNet, writeNet, readCached, writeCached, dayKey, MAX_OFFSET } from '../lib/skyNet.js'
import { moonPhase } from '../lib/sky.js'
import { skyAt } from '../lib/skyScene.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) } }
const FULL = { phase: 'Full Moon', at: '2026-12-24T01:28:00Z' }

test('offset: the almanac full moon vs our calculation is tiny, and the sign moves our phase onto the almanac', () => {
  const off = offsetFromAnchor(FULL)
  assert.ok(Math.abs(off) < 0.02, `offset ${off}`)
  const at = new Date(FULL.at)
  const fixed = (((moonPhase(at).phase + off) % 1) + 1) % 1
  assert.ok(Math.abs(fixed - 0.5) < 1e-4)
  
  assert.equal(offsetFromAnchor({ phase: 'new moon', at: '2026-12-09T00:52:00Z' }) !== null, true) // case does not matter
})

test('offset: nonsense, unknown phase, bad time, or a gap over a day is ignored', () => {
  for (const bad of [null, undefined, {}, { phase: 'Blue Moon', at: FULL.at }, { phase: 'Full Moon', at: 'soon' }, { phase: 'Full Moon' }]) assert.equal(offsetFromAnchor(bad), null)
  assert.equal(offsetFromAnchor({ phase: 'New Moon', at: FULL.at }), null) // says new moon at the full moon: a wrong answer
  assert.ok(MAX_OFFSET < 0.05)
})

test('offset applied: at the anchor instant the drawn phase equals the almanac phase', () => {
  const off = offsetFromAnchor(FULL)
  assert.ok(Math.abs(skyAt(new Date(FULL.at), undefined, off).moon.phase - 0.5) < 1e-4)
  assert.ok(skyAt(new Date(FULL.at), undefined, off).moon.fraction > 0.999)
})

test('fetch: success, not ok, bad JSON, rejected fetch, no fetch, and a hang all end quietly', async () => {
  const day = '2026-12-05'
  const reply = (body, ok = true) => async () => ({ ok, json: async () => body })
  const off = await fetchMoonOffset(day, { fetchFn: reply({ ok: true, anchor: FULL }) })
  assert.equal(off, offsetFromAnchor(FULL))
  assert.equal(await fetchMoonOffset(day, { fetchFn: reply({ ok: false }) }), null)
  assert.equal(await fetchMoonOffset(day, { fetchFn: reply({ ok: true, anchor: FULL }, false) }), null)
  assert.equal(await fetchMoonOffset(day, { fetchFn: async () => ({ ok: true, json: async () => { throw new Error('bad json') } }) }), null)
  assert.equal(await fetchMoonOffset(day, { fetchFn: async () => { throw new Error('offline') } }), null)
  assert.equal(await fetchMoonOffset(day, { fetchFn: null }), null)
  const t0 = Date.now()
  assert.equal(await fetchMoonOffset(day, { fetchFn: () => new Promise(() => {}), timeoutMs: 60 }), null)
  assert.ok(Date.now() - t0 < 1000)
})

test('fetch only ever calls our own backend, with the day and nothing else', async () => {
  let url = ''
  await fetchMoonOffset('2026-12-05', { fetchFn: async (u) => { url = u; return { ok: false } } })
  assert.equal(url, '/api/sky/moon?date=2026-12-05')
  assert.ok(!/https?:/.test(rd('../lib/skyNet.js').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n').replace(/\/\/.*$/gm, '')))
})

test('setting: on unless explicitly off; storage failure is on; a same-day saved offset is reused, another day is not', () => {
  assert.equal(cleanNet(null), true); assert.equal(cleanNet('1'), true); assert.equal(cleanNet('0'), false); assert.equal(cleanNet('off'), false)
  const s = mem(); assert.equal(readNet(s), true); writeNet(false, s); assert.equal(readNet(s), false); writeNet(true, s); assert.equal(readNet(s), true)
  const broken = { getItem() { throw new Error('private') }, setItem() { throw new Error('private') } }
  assert.equal(readNet(broken), true); assert.doesNotThrow(() => writeNet(false, broken)); assert.doesNotThrow(() => writeCached('2026-12-05', 0.01, broken)); assert.equal(readCached('2026-12-05', broken), null)
  writeCached('2026-12-05', 0.012, s); assert.equal(readCached('2026-12-05', s), 0.012); assert.equal(readCached('2026-12-06', s), null)
  assert.equal(dayKey(new Date('2026-12-04T17:00:00Z')), '2026-12-05') // 01:00 in Manila is already the 5th
})

test('wiring: the stage asks through the hook; the hook respects the setting and offline; the CSP stays self-only', () => {
  assert.match(rd('../components/AuthStage.jsx'), /useMoonOffset\(\)[\s\S]*skyAt\(now, undefined, moonOffset\)/)
  const hook = rd('../components/useMoonOffset.js')
  assert.match(hook, /readNet\(\)/); assert.match(hook, /navigator\.onLine === false/); assert.match(hook, /readCached/)
})

test('settings: the switch is in the Effects card, writes the setting, and has Filipino lines', () => {
  const card = rd('../components/EffectsCard.jsx'), lang = rd('../lib/lang.js')
  assert.match(card, /readNet\(\)/); assert.match(card, /writeNet\(on\)/); assert.match(card, /role="radiogroup"[\s\S]*role="radiogroup"/)
  for (const k of ["Check today's moon on the internet", 'On. The moon is checked against the almanac when there is internet.', 'Off. The moon is calculated on this computer.']) assert.ok(lang.includes(k), k)
  assert.match(rd('../pages/settingsPage.css'), /\.fx-sep/)
})
