import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTest, emptyPart, cleanTest, shufflePerm, newSetOrder, setItemMap, keyForSet, setsNotReady, setLettersOf, remapKey } from '../lib/tests.js'
import { buildSheet, buildBatch, qrPayload, parseQrPayload, printError, DEFAULT_PRINT } from '../lib/sheet.js'

const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
const school = { schoolName: 'Sta. Ines IHS', schoolYear: '2026-2027' }

// Part I: 6 multiple choice items, Part II: 4 true or false items.
const mk = (sets = 3) => {
  const t = emptyTest('c1', '2026-2027', '1')
  t.id = 'test_abc123xyz'; t.title = 'Quiz'
  t.parts = [{ ...emptyPart('mc'), id: 'p1', count: 6 }, { ...emptyPart('tf'), id: 'p2', count: 4 }]
  t.key = ['A', 'B', 'C', 'D', 'A', 'B', 'T', 'F', 'T', 'F']
  t.special = { 2: 'bonus', 9: 'void' }
  t.sets = sets
  t.setOrders = {}
  for (const L of ['B', 'C', 'D'].slice(0, sets - 1)) t.setOrders[L] = newSetOrder(t, seeded(L.charCodeAt(0)))
  return t
}

test('a shuffle is a real permutation and never the original order', () => {
  for (let n = 2; n <= 40; n++) {
    const p = shufflePerm(n, seeded(n))
    assert.deepEqual([...p].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i))
    assert.ok(p.some((v, i) => v !== i))
  }
  assert.deepEqual(shufflePerm(1), [0])
  assert.deepEqual(shufflePerm(0), [])
})

test('items are shuffled inside their own part only', () => {
  const t = mk()
  for (const L of ['B', 'C']) {
    const { map, ready } = setItemMap(t, L)
    assert.ok(ready)
    assert.deepEqual(map.slice(0, 6).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6])
    assert.deepEqual(map.slice(6).sort((a, b) => a - b), [7, 8, 9, 10])
  }
  assert.deepEqual(setItemMap(t, 'A').map, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

test('the key of a set follows its items, with bonus and void marks', () => {
  const t = mk()
  const A = keyForSet(t, 'A')
  assert.deepEqual(A.key, t.key)
  const { map } = setItemMap(t, 'B')
  const B = keyForSet(t, 'B')
  assert.ok(B.ready)
  B.key.forEach((a, i) => assert.equal(a, t.key[map[i] - 1]))
  // the same multiset of answers, and marks moved with their items
  assert.deepEqual([...B.key].sort(), [...t.key].sort())
  assert.equal(Object.keys(B.special).length, 2)
  for (const [n, v] of Object.entries(B.special)) assert.equal(t.special[map[n - 1]], v)
})

test('cleanTest keeps a good shuffle, drops one that no longer fits, and limits the number of sets', () => {
  const t = mk()
  const kept = cleanTest(t)
  assert.deepEqual(kept.setOrders.B, t.setOrders.B)
  const grown = cleanTest({ ...t, parts: [{ ...t.parts[0], count: 7 }, t.parts[1]] })
  assert.equal(grown.setOrders.B.p1, undefined) // Part I changed size: needs a new shuffle
  assert.deepEqual(grown.setOrders.B.p2, t.setOrders.B.p2) // Part II keeps its own
  assert.deepEqual(setsNotReady(grown), ['B', 'C'])
  assert.equal(cleanTest({ ...t, sets: 9 }).sets, 4)
  assert.equal(cleanTest({ ...t, sets: 'x' }).sets, 1)
  const one = cleanTest({ ...t, sets: 1 })
  assert.deepEqual(one.setOrders, {})
  assert.deepEqual(setLettersOf(one), ['A'])
})

test('a shuffle follows its part when parts move', () => {
  const t = mk()
  const before = keyForSet(t, 'B')
  const moved = remapKey(t, { ...t, parts: [t.parts[1], t.parts[0]] })
  const after = keyForSet(moved, 'B')
  assert.deepEqual(after.key.slice(4), before.key.slice(0, 6))
  assert.deepEqual(after.key.slice(0, 4), before.key.slice(6))
})

test('a set that is not shuffled has no key and blocks printing', () => {
  const t = mk()
  t.setOrders.C = {}
  assert.deepEqual(keyForSet(t, 'C').key.filter(Boolean), [])
  assert.equal(keyForSet(t, 'C').ready, false)
  assert.match(printError(t, ['A', 'B', 'C']), /Set C needs a new shuffle/)
  assert.equal(printError(t, ['A', 'B']), '')
  assert.equal(printError(mk(1), ['']), '')
})

test('QR text: the set letter is the fifth part, and old codes still read', () => {
  const t = mk()
  assert.equal(qrPayload(t, { id: 'lrn_abc' }, 1, false, 'B'), 'K1.ABC123XYZ'.slice(0, 3) + qrPayload(t, { id: 'lrn_abc' }, 1, false, 'B').slice(3))
  const text = qrPayload(t, { id: 'lrn_mx4' }, 2, false, 'C')
  assert.ok(text.endsWith('.mx4.2.C'))
  assert.deepEqual(parseQrPayload(text), { test: text.split('.')[1], learner: 'mx4', key: false, page: 2, set: 'C', bubble: null })
  assert.equal(qrPayload(t, null, 1), `K1.${text.split('.')[1]}..1`) // no set: as in s13
  assert.deepEqual(parseQrPayload('K1.ABCDEF.mx4ac2.1'), { test: 'ABCDEF', learner: 'mx4ac2', key: false, page: 1, set: '', bubble: null })
  assert.equal(parseQrPayload('K1.ABCDEF.KEY.1.B').set, 'B')
  assert.equal(parseQrPayload('K1.ABCDEF.KEY.1.Z'), null)
  // the bubble size rides along as a last part: S0 small, S1 normal, S2 large, S3 extra large
  const sized = qrPayload(t, { id: 'lrn_mx4' }, 2, false, 'C', 1.2)
  assert.ok(sized.endsWith('.2.C.S2'))
  assert.deepEqual(parseQrPayload(sized), { test: text.split('.')[1], learner: 'mx4', key: false, page: 2, set: 'C', bubble: 1.2 })
  assert.equal(parseQrPayload('K1.ABCDEF.mx4.1.S3').bubble, 1.4)
  assert.equal(parseQrPayload('K1.ABCDEF.mx4.1.S9').bubble, null) // an unknown size falls back to the Print page size
})

const filled = (sheet) => sheet.pages.flatMap((pg) => pg.els.filter((e) => e.t === 'circle' && e.fill !== 'none').map((e) => pg.bubbles.find((b) => b.x === e.x && b.y === e.y)))

test('the key sheet of a set fills that set\'s answers and shows the set letter', () => {
  const t = mk()
  for (const L of ['A', 'B', 'C']) {
    const sh = buildSheet({ school, test: t, opts: DEFAULT_PRINT, mode: 'key', set: L })
    const want = keyForSet(t, L)
    const got = filled(sh).map((b) => [b.n, b.tag]).sort((a, b) => a[0] - b[0])
    const expect = want.key.map((a, i) => [i + 1, a]).filter(([n, a]) => a && !want.special[n])
    assert.deepEqual(got, expect)
    const texts = sh.pages[0].els.filter((e) => e.t === 'text').map((e) => e.text)
    assert.ok(texts.includes(L) && texts.includes('SET'))
    assert.ok(texts.some((x) => x.includes(`SET ${L}`)))
  }
})

test('learner sheets of one test share the same bubbles; a one-set test has no set box', () => {
  const t = mk()
  const a = buildSheet({ school, test: t, opts: DEFAULT_PRINT, set: 'A' })
  const b = buildSheet({ school, test: t, opts: DEFAULT_PRINT, set: 'B' })
  assert.deepEqual(a.pages[0].bubbles, b.pages[0].bubbles)
  const one = buildSheet({ school, test: mk(1), opts: DEFAULT_PRINT, set: 'B' })
  assert.ok(!one.pages[0].els.some((e) => e.t === 'text' && e.text === 'SET'))
  assert.ok(!one.pages[0].els.some((e) => e.t === 'text' && /Set /.test(e.text)))
  // with the QR off and the school name off the title and set box still fit
  const bare = buildSheet({ school, test: t, opts: { ...DEFAULT_PRINT, qr: false, letterhead: false }, set: 'C' })
  assert.equal(bare.pages.length, 1)
})

test('batches hand out the sets in turn', () => {
  const t = mk()
  const people = Array.from({ length: 7 }, (_, i) => ({ id: `lrn_${i}`, lastName: `L${i}`, firstName: 'F', middleName: '', sex: 'M' }))
  const b = buildBatch({ school, test: t, opts: DEFAULT_PRINT, people, extra: 2, letters: ['A', 'B', 'C'] })
  assert.equal(b.sheets, 9)
  assert.equal(b.seq.length, 9)
  const sets = b.seq.map((pg) => pg.els.filter((e) => e.t === 'text' && e.text.length === 1 && 'ABC'.includes(e.text) && e.size > 5)[0].text)
  assert.deepEqual(sets, ['A', 'B', 'C', 'A', 'B', 'C', 'A', 'B', 'C']) // learners 1-7, then the 2 extras keep turning

  const blank = buildBatch({ school, test: t, opts: DEFAULT_PRINT, copies: 5, letters: ['B', 'C'] })
  const bl = blank.seq.map((pg) => pg.els.filter((e) => e.t === 'text' && e.size > 5)[0].text)
  assert.deepEqual(bl, ['B', 'C', 'B', 'C', 'B'])
  assert.equal(blank.layout.pages.length, 2) // each distinct page once

  const keys = buildBatch({ school, test: t, opts: DEFAULT_PRINT, mode: 'key', letters: ['A', 'B', 'C'] })
  assert.equal(keys.sheets, 3)
  assert.equal(keys.seq.length, 3)

  const plain = buildBatch({ school, test: mk(1), opts: DEFAULT_PRINT, copies: 3 }) // as before s11
  assert.equal(plain.seq.length, 3)
  assert.equal(plain.layout.pages.length, 1)
})
