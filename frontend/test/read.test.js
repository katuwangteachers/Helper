import test from 'node:test'
import assert from 'node:assert/strict'
import { scanSheet } from '../lib/scan.js'
import { buildSheet, DEFAULT_PRINT } from '../lib/sheet.js'
import { emptyTest, emptyPart, bubblesOf } from '../lib/tests.js'
import { readItems, scoreItems, readBubbles, checkSheet } from '../lib/read.js'
import { photo, school, IW, IH, QUAD, turned } from './scanFx.js'

const mk = () => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 'test_abc123xyz'; t.title = 'Quiz'
  t.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 10, points: 2 }]
  t.key = Array.from({ length: 40 }, (_, i) => (i < 30 ? 'ABCD'[i % 4] : i % 2 ? 'T' : 'F'))
  t.special = { 5: 'bonus', 6: 'void' }
  return t
}
// Shade bubbles in the drawing: plan[n] = tag (solid), or { tag, r: 0.4 } for a part-shaded bubble, or an array for two.
function shade(sheet, plan) {
  const pg = sheet.pages[0]
  const extra = []
  for (const b of pg.bubbles) {
    const p = plan[b.n]; if (!p) continue
    for (const q of [].concat(p)) {
      const o = typeof q === 'string' ? { tag: q, r: 1 } : q
      if (o.tag === b.tag) extra.push({ t: 'circle', x: b.x, y: b.y, r: b.r * o.r, fill: '#111111', stroke: '#111111', sw: 0.3 })
    }
  }
  return { ...sheet, pages: [{ ...pg, els: [...pg.els, ...extra] }, ...sheet.pages.slice(1)] }
}
const run = (plan, { quad = QUAD, size = [IW, IH], opts = {} } = {}) => {
  const t = mk()
  const sh = shade(buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, ...opts } }), plan)
  const s = scanSheet(photo(sh, quad, size[0], size[1]))
  assert.equal(s.ok, true, s.reason)
  return { t, s, sh, out: checkSheet(s.rectified, buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, ...opts } }).pages[0].bubbles, t, '') }
}

test('a tilted photo with the right answers, wrong ones, blanks, doubles and faint marks is read item by item', () => {
  const plan = {}
  const t = mk()
  for (let n = 1; n <= 40; n++) plan[n] = t.key[n - 1] // everyone right...
  plan[2] = 'D' // wrong
  plan[3] = undefined // blank
  plan[4] = ['A', 'B'] // double
  plan[7] = { tag: 'C', r: 0.35 } // faint but the right answer (key of 7 is C)
  plan[32] = 'F' // wrong (key T)
  const { out } = run(plan)
  const row = (n) => out.rows.find((r) => r.n === n)
  assert.equal(row(1).status, 'ok'); assert.equal(row(1).correct, true)
  assert.equal(row(2).answer, 'D'); assert.equal(row(2).correct, false)
  assert.equal(row(3).status, 'blank'); assert.equal(row(3).correct, false)
  assert.equal(row(4).status, 'double'); assert.deepEqual(row(4).marks, ['A', 'B'])
  assert.equal(row(7).status, 'light'); assert.equal(row(7).correct, true)
  assert.equal(row(32).answer, 'F'); assert.equal(row(32).correct, false)
  // bonus (5) counts for everyone, void (6) does not count
  assert.equal(row(5).correct, true); assert.equal(row(6).max, 0); assert.equal(row(6).correct, null)
  // points: 30 mc at 1 point, minus void 6 = 29; 10 tf at 2 points = 20; total 49
  assert.equal(out.total, 49)
  // lost: item 2, 3, 4 (1 each) and item 31 (2 points)
  assert.equal(out.score, 49 - 1 - 1 - 1 - 2)
  assert.equal(out.blank, 1); assert.equal(out.doubles, 1); assert.equal(out.light, 1)
  assert.ok(out.match > 0.95)
})

test('every item is read right when only the key is shaded, on A4 sideways and upside down', () => {
  const t = mk(); const plan = {}
  for (let n = 1; n <= 40; n++) plan[n] = t.key[n - 1]
  for (const k of [0, 1, 2, 3]) {
    const tq = turned(QUAD, k)
    const { out } = run(plan, { quad: tq.q, size: [tq.w, tq.h] })
    assert.equal(out.score, out.total, `turn ${k}: ${out.score}/${out.total}`)
    assert.equal(out.wrong + out.blank + out.doubles, 0, `turn ${k}`)
  }
})

test('a nearly empty sheet and a sheet of the wrong test are flagged', () => {
  const { out } = run({})
  assert.ok(out.blank >= 38)
  assert.ok(out.flags.some((f) => /blank/.test(f)))
  // a sheet printed for a different layout: read with the bubbles of a 50-item test of four choices
  const t = mk(); const plan = {}; for (let n = 1; n <= 40; n++) plan[n] = t.key[n - 1]
  const sh = shade(buildSheet({ school, test: t, opts: DEFAULT_PRINT }), plan)
  const s = scanSheet(photo(sh, QUAD, IW, IH))
  const t2 = emptyTest('c1', '2026-2027', '1'); t2.parts = [{ ...emptyPart('pool'), count: 10, poolSize: 8, tagStyle: 'numbers' }, { ...emptyPart('mc'), count: 40 }]
  const b2 = buildSheet({ school, test: t2, opts: { ...DEFAULT_PRINT, bubble: 1.4 } }).pages[0].bubbles
  const lay = readBubbles(s.rectified, b2)
  assert.ok(lay.match < 0.6, `match ${lay.match}`)
})

test('no key: answers are read and the score waits', () => {
  const t = mk(); t.key = []; t.special = {}
  const items = readItems([{ n: 1, tag: 'A', fill: 0.9 }, { n: 1, tag: 'B', fill: 0 }, { n: 2, tag: 'A', fill: 0 }, { n: 2, tag: 'B', fill: 0 }])
  const r = scoreItems(t, '', items)
  assert.equal(r.haveKey, false); assert.equal(r.score, 0); assert.equal(r.rows[0].answer, 'A'); assert.equal(r.rows[1].status, 'blank')
})

test('erased smudge next to a firm mark is not a double; two firm marks are', () => {
  const items = readItems([
    { n: 1, tag: 'A', fill: 0.9 }, { n: 1, tag: 'B', fill: 0.3 }, { n: 1, tag: 'C', fill: 0 },
    { n: 2, tag: 'A', fill: 0.8 }, { n: 2, tag: 'B', fill: 0.7 }, { n: 2, tag: 'C', fill: 0 },
  ])
  assert.equal(items[0].status, 'ok'); assert.equal(items[0].answer, 'A')
  assert.equal(items[1].status, 'double')
})

test('set B: the key of the set is used and page two only scores its own items', () => {
  const t = mk(); t.sets = 2
  t.setOrders = { B: Object.fromEntries(t.parts.map((p) => [p.id, Array.from({ length: p.count }, (_, i) => (i + 1) % p.count)])) }
  const items = [{ n: 1, status: 'ok', answer: 'B', marks: ['B'], fills: {} }] // item 1 of set B = item 2 of set A, key 'B'
  const r = scoreItems(t, 'B', items)
  assert.equal(r.rows[0].key, 'B'); assert.equal(r.rows[0].correct, true)
  const r2 = scoreItems(t, 'A', [{ n: 1, status: 'ok', answer: 'A' }, { n: 2, status: 'ok', answer: 'B' }], new Set([2]))
  assert.equal(r2.rows.length, 1)
})
