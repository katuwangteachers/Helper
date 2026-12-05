import test from 'node:test'
import assert from 'node:assert/strict'
import { readItems } from '../lib/read.js'

const row = (n, spec) => ['A', 'B', 'C', 'D'].map((tag) => ({ n, tag, fill: spec[tag]?.[0] || 0, thick: spec[tag]?.[1] ?? 0 }))

test('a checker\'s pen slash across bubble A does not turn a light pencil answer into a double', () => {
  const [it] = readItems(row(15, { A: [0.3, 0], B: [0.4, 0.8] })) // slash: thin; answer B: solid
  assert.equal(it.status, 'light')
  assert.equal(it.answer, 'B')
})

test('a slash that is darker than the pencil answer no longer wins', () => {
  const [it] = readItems(row(49, { A: [0.9, 0.1], D: [0.5, 0.8] }))
  assert.equal(it.answer, 'D')
  assert.equal(it.status, 'ok')
})

test('two solid bubbles are still a double', () => {
  const [it] = readItems(row(44, { A: [1, 1], B: [1, 1] }))
  assert.equal(it.status, 'double')
})

test('a light grainy pencil with no solid bubble still counts (nothing is thick, so thin ink is used as before)', () => {
  const [it] = readItems(row(3, { C: [0.5, 0.05] }))
  assert.equal(it.answer, 'C')
})

test('reads without a thickness (old data) behave as before', () => {
  const [it] = readItems(['A', 'B', 'C', 'D'].map((tag) => ({ n: 1, tag, fill: tag === 'B' ? 1 : 0 })))
  assert.equal(it.answer, 'B')
})
