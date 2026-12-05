import test from 'node:test'
import assert from 'node:assert/strict'
import { upsertSaved, removeSaved, SAVED_CAP } from '../lib/resultsSaved.js'

const e = (id) => ({ id, name: id, at: '2026-12-03T00:00:00.000Z' })
test('saving a test again replaces its record and puts it first', () => {
  const l = upsertSaved(upsertSaved([], e('a')), e('b'))
  assert.deepEqual(upsertSaved(l, { ...e('a'), name: 'new' }).map((x) => x.id), ['a', 'b'])
  assert.equal(upsertSaved(l, { ...e('a'), name: 'new' })[0].name, 'new')
})
test('the list is capped and a record can be removed', () => {
  let l = []
  for (let i = 0; i < SAVED_CAP + 5; i++) l = upsertSaved(l, e(`t${i}`))
  assert.equal(l.length, SAVED_CAP); assert.equal(l[0].id, `t${SAVED_CAP + 4}`)
  assert.equal(removeSaved(l, 't10').some((x) => x.id === 't10'), false)
  assert.deepEqual(upsertSaved(null, e('x')).map((x) => x.id), ['x'])
})
