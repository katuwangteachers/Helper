import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { scoreItems } from '../lib/read.js'
import { scoreId, makeScore, planSave, missingLearners, saveBlocker, sheetNeedsLook } from '../lib/scores.js'

const mk = (count = 4) => {
  const t = emptyTest('c1', '2026-2027', '2'); t.id = 'test_zignus'
  t.parts = [{ ...emptyPart('mc'), count, points: 1, choices: 4 }]
  t.key = ['A', 'B', 'C', 'D'].slice(0, count)
  return t
}
// a pretend reading: [answer, status] per item
const reading = (t, rows, match = 1, flags = []) => {
  const items = rows.map(([a, st], i) => ({ n: i + 1, answer: a, status: st, marks: a ? a.split('') : [] }))
  const r = scoreItems(t, '', items)
  return { ...r, match, flags, shift: [0, 0] }
}
const learner = { id: 'lrn_a1', classId: 'c1' }

test('one record per learner and test, with the answers kept', () => {
  const t = mk(), r = reading(t, [['A', 'ok'], ['C', 'ok'], ['', 'blank'], ['D', 'ok']])
  const s = makeScore({ test: t, learner, read: r, file: 'a.jpg', now: 'T' })
  assert.equal(s.id, scoreId('test_zignus', 'lrn_a1'))
  assert.equal(s.score, 2); assert.equal(s.total, 4); assert.equal(s.complete, true); assert.equal(s.status, 'ok')
  assert.deepEqual(s.answers[2], { a: 'C', st: 'ok', ok: false })
  assert.deepEqual(s.answers[3], { a: '', st: 'blank', ok: false })
})

test('a double is kept as the two letters, scores 0 and asks for a look', () => {
  const t = mk(), r = reading(t, [['A', 'ok'], ['BC', 'double'], ['C', 'ok'], ['D', 'ok']])
  const s = makeScore({ test: t, learner, read: r, file: 'a.jpg' })
  assert.equal(s.answers[2].a, 'BC'); assert.equal(s.score, 3); assert.equal(s.status, 'check')
})

test('no key: answers saved, score empty', () => {
  const t = mk(); t.key = []
  const s = makeScore({ test: t, learner, read: reading(t, [['A', 'ok'], ['B', 'ok'], ['C', 'ok'], ['D', 'ok']]), file: 'a.jpg' })
  assert.equal(s.score, null); assert.equal(s.answers[4].a, 'D')
})

test('two pages of one test add up and the record becomes complete', () => {
  const t = mk(4)
  const p1 = reading(t, [['A', 'ok'], ['B', 'ok'], ['', 'blank'], ['', 'blank']])
  const a = makeScore({ test: t, learner, page: 1, read: { ...p1, rows: p1.rows.slice(0, 2), score: 2, total: 2 }, file: 'p1.jpg' })
  assert.equal(a.complete, false)
  const p2 = reading(t, [['', 'blank'], ['', 'blank'], ['C', 'ok'], ['X', 'ok']])
  const b = makeScore({ test: t, learner, page: 2, read: { ...p2, rows: p2.rows.slice(2), score: 1, total: 2 }, file: 'p2.jpg', previous: a })
  assert.equal(b.score, 3); assert.equal(b.total, 4); assert.equal(b.complete, true); assert.deepEqual(Object.keys(b.pages), ['1', '2'])
})

test('saving the same page again replaces it, not adds to it', () => {
  const t = mk(), r1 = reading(t, [['A', 'ok'], ['B', 'ok'], ['C', 'ok'], ['D', 'ok']]), r2 = reading(t, [['A', 'ok'], ['A', 'ok'], ['A', 'ok'], ['A', 'ok']])
  const a = makeScore({ test: t, learner, read: r1, file: 'old.jpg' })
  const b = makeScore({ test: t, learner, read: r2, file: 'new.jpg', previous: a })
  assert.equal(b.score, 1); assert.equal(b.pages[1].file, 'new.jpg')
})

test('planSave: first sheet of a learner is new, a second one in the list or a different file already saved asks', () => {
  const t = mk(), saved = [makeScore({ test: t, learner: { id: 'lrn_b2' }, read: reading(t, [['A', 'ok'], ['B', 'ok'], ['C', 'ok'], ['D', 'ok']]), file: 'saved.jpg' })]
  const plan = planSave([
    { id: 1, learnerId: 'lrn_a1', page: 1, file: 'x.jpg' },
    { id: 2, learnerId: 'lrn_a1', page: 1, file: 'y.jpg' },
    { id: 3, learnerId: 'lrn_b2', page: 1, file: 'z.jpg' },
    { id: 4, learnerId: 'lrn_b2', page: 1, file: 'saved.jpg' }, // the same file again after a restart: nothing to ask... but it is the second in the list
    { id: 5, learnerId: '', page: 1, file: 'w.jpg' },
  ], saved)
  assert.equal(plan[1].state, 'new'); assert.equal(plan[2].state, 'listed'); assert.equal(plan[2].other, 'x.jpg')
  assert.equal(plan[3].state, 'saved'); assert.equal(plan[3].other, 'saved.jpg'); assert.equal(plan[4].state, 'listed'); assert.equal(plan[5].state, 'new')
  const again = planSave([{ id: 9, learnerId: 'lrn_b2', page: 1, file: 'saved.jpg' }], saved)
  assert.equal(again[9].state, 'new') // the same file saved again just updates
  const p2 = planSave([{ id: 9, learnerId: 'lrn_b2', page: 2, file: 'q.jpg' }], saved)
  assert.equal(p2[9].state, 'new') // another page of the same learner is fine
})

test('missing learners and blockers in plain words', () => {
  const ls = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.deepEqual(missingLearners(ls, [{ learnerId: 'b' }]).map((l) => l.id), ['a', 'c'])
  const t = mk(), r = reading(t, [['A', 'ok'], ['B', 'ok'], ['C', 'ok'], ['D', 'ok']])
  assert.equal(saveBlocker({ read: r, test: t, learnerId: 'a' }), '')
  assert.match(saveBlocker({ read: r, test: t, learnerId: '' }), /whose paper/)
  assert.match(saveBlocker({ read: r, test: t, learnerId: 'a', isKey: true }), /key sheet/)
  assert.match(saveBlocker({ read: { ...r, match: 0.2 }, test: t, learnerId: 'a' }), /do not line up/)
  assert.match(saveBlocker({ read: r, test: null, learnerId: 'a' }), /test/)
  assert.equal(sheetNeedsLook(r, ['The paper was sideways or upside down in the photo. It was turned upright.']), false)
  assert.equal(sheetNeedsLook(r, ['The photo is small (about 120 dpi).']), true)
})
