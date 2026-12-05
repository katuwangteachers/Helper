// avatar A4: Dong's lines.
import test from 'node:test'
import assert from 'node:assert/strict'
import { LINES, PAPERS_MANY, dongLine, helloKind, licenseLine, papersKind } from '../lib/dongLines.js'
import { FIL, makeT } from '../lib/lang.js'

const MAX_EN = 90
const MAX_FIL = 100
const VARS = { n: 999, a: 999, b: 999, left: 999, m: 99, time: '99 min', test: 'Science 10 Quiz' }
const variants = Object.entries(LINES).flatMap(([kind, k]) => k.lines.flatMap((v) => [v].flat().map((en) => ({ kind, k, en }))))
const buttons = Object.values(LINES).flatMap((k) => [k.button, k.oneButton]).filter(Boolean)
const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
const filled = (s) => s.replace(/\{(\w+)\}/g, (_, name) => String(VARS[name]))

test('every line and button has Filipino, with the same placeholders', () => {
  for (const { en } of variants) {
    assert.ok(FIL[en], `no Filipino for: ${en}`)
    assert.deepEqual(holes(FIL[en]), holes(en), en)
  }
  for (const b of buttons) assert.ok(FIL[b], b)
})

test('lines stay short enough for the bubble in both languages', () => {
  for (const { en } of variants) {
    assert.ok(filled(en).length <= MAX_EN, `${filled(en).length}: ${en}`)
    assert.ok(filled(FIL[en]).length <= MAX_FIL, `${filled(FIL[en]).length}: ${FIL[en]}`)
  }
})

test('no clock puns when something is wrong', () => {
  const pun = /\b(clocks?|tick|tock|time|hands?|stopwatch|ding|dong|orasan|oras|kamay)\b/i
  const wrong = variants.filter((v) => v.k.tone === 'warn')
  assert.ok(wrong.length >= 8)
  for (const { kind, en } of wrong) { assert.ok(!pun.test(en), `${kind}: ${en}`); assert.ok(!pun.test(FIL[en]), `${kind}: ${FIL[en]}`) }
  for (const kind of Object.keys(LINES)) if (/^(warn|error)/.test(kind)) assert.equal(LINES[kind].tone, 'warn', kind)
})

test('one and many read correctly', () => {
  assert.equal(dongLine('progress.start', { n: 1 }).text, "Let's go! 1 sheet to check.")
  assert.equal(dongLine('progress.start', { n: 40 }).text, "Let's go! 40 sheets to check.")
  assert.equal(dongLine('progress.failed', { n: 1 }).button, 'Show it')
  assert.equal(dongLine('progress.failed', { n: 3 }).button, 'Show them')
  for (const [kind, k] of Object.entries(LINES)) {
    if (!k.count) continue
    for (let seed = 0; seed < k.lines.length; seed++) {
      assert.equal(k.lines[seed].length, 2, `${kind}: needs a singular`)
      const one = dongLine(kind, { ...VARS, [k.count]: 1 }, { seed }).text
      assert.ok(!/\b1 (more )?(sheets|papers|days)\b/.test(one), one)
    }
  }
})

test('a bubble never shows an empty placeholder or a count of zero', () => {
  assert.equal(dongLine('notice.sheets', {}), null)
  assert.equal(dongLine('notice.sheets', { n: 0 }), null)
  assert.equal(dongLine('notice.papers', { n: 2 }), null)
  assert.equal(dongLine('nope'), null)
  assert.equal(dongLine('progress.running', { a: 40, b: 40, left: 0 }).text, 'Sheet 40 of 40 checked. 0 to go.')
  for (const [kind] of Object.entries(LINES)) assert.ok(!/[{}]/.test(dongLine(kind, VARS).text), kind)
})

test('variants rotate with the seed, and notices have at least two', () => {
  assert.notEqual(dongLine('success.saved', {}, { seed: 0 }).text, dongLine('success.saved', {}, { seed: 1 }).text)
  assert.equal(dongLine('success.saved', {}, { seed: 2 }).text, dongLine('success.saved', {}, { seed: 0 }).text)
  for (const [kind, k] of Object.entries(LINES)) if (kind.startsWith('notice.')) assert.ok(k.lines.length >= 2, kind)
})

test('Filipino comes out translated and filled', () => {
  const line = dongLine('notice.backup', { n: 20 }, { t: makeT('fil') })
  assert.equal(line.text, '20 araw na ang huli mong backup. Mag-save ng kopya ngayon?')
  assert.equal(line.button, FIL['Back up now'])
})

test('the right kind is chosen for the time, the pile of papers and the license', () => {
  assert.deepEqual([8, 13, 19].map(helloKind), ['hello.morning', 'hello.afternoon', 'hello.evening'])
  assert.equal(papersKind(PAPERS_MANY), 'notice.papers')
  assert.equal(papersKind(PAPERS_MANY + 1), 'notice.papersMany')
  assert.deepEqual(licenseLine({ state: 'active', daysLeft: 5 }), { kind: 'warn.license', vars: { n: 5 } })
  assert.equal(licenseLine({ state: 'active', daysLeft: 0 }).kind, 'warn.licenseToday')
  assert.deepEqual(licenseLine({ state: 'grace', graceDays: 7, daysLeft: -2 }), { kind: 'warn.licenseGrace', vars: { n: 5 } })
  assert.equal(licenseLine({ state: 'grace', graceDays: 7, daysLeft: -7 }).kind, 'warn.licenseGraceEnd')
})
