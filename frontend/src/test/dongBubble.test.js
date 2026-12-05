// avatar A3: the speech bubble.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bubbleButtons, cleanLines, cleanTail, escCloses } from '../lib/dongBubble.js'
import { FIL } from '../lib/lang.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const jsx = read('components/DongBubble.jsx')
const css = read('components/dongBubble.css')
const go = () => {}

test('at most two lines, and empty ones are dropped', () => {
  assert.deepEqual(cleanLines(['a', '', 'b', 'c']), ['a', 'b'])
  assert.deepEqual(cleanLines('one'), ['one'])
  assert.deepEqual(cleanLines(undefined), [])
})

test('an action always comes with a way out, and there are never more than two buttons', () => {
  const alone = bubbleButtons({ label: 'Check them', onClick: go }, undefined, go, 'Later')
  assert.deepEqual(alone.map((b) => [b.label, b.kind]), [['Check them', 'primary'], ['Later', 'secondary']])
  const two = bubbleButtons({ label: 'A', onClick: go }, { label: 'B', onClick: go }, go, 'Later')
  assert.deepEqual(two.map((b) => b.label), ['A', 'B'])
  assert.deepEqual(bubbleButtons(undefined, undefined, go, 'Later'), [])
  assert.deepEqual(bubbleButtons({ label: '', onClick: go }, undefined, go, 'Later'), [])
})

test('Esc closes the bubble, but not when a pop-up or a text box should get it', () => {
  const esc = { key: 'Escape', target: { tagName: 'BODY' } }
  assert.equal(escCloses(esc, false), true)
  assert.equal(escCloses(esc, true), false)
  assert.equal(escCloses({ ...esc, key: 'Enter' }, false), false)
  assert.equal(escCloses({ ...esc, defaultPrevented: true }, false), false)
  assert.equal(escCloses({ ...esc, target: { tagName: 'INPUT' } }, false), false)
  assert.equal(escCloses({ ...esc, target: { tagName: 'DIV', isContentEditable: true } }, false), false)
})

test('the tail is down unless asked otherwise', () => {
  assert.equal(cleanTail('right'), 'right')
  assert.equal(cleanTail('sideways'), 'down')
})

test('the bubble is a status message with real buttons, and never takes focus', () => {
  assert.match(jsx, /role=\{live \? 'status' : undefined\}/)
  assert.match(jsx, /<button key=\{b\.kind\} type="button"/)
  for (const bad of ['autoFocus', '.focus(', 'tabIndex', 'aria-modal="true" aria']) assert.ok(!jsx.includes(bad), bad)
})

test('"Later" has a Filipino line', () => { assert.ok(FIL.Later) })

test('the bubble uses theme tokens only, wraps long text, does not move and is not printed', () => {
  assert.ok(!/#[0-9A-Fa-f]{3,8}\b/.test(css), 'no fixed colours')
  assert.match(css, /overflow-wrap: anywhere/)
  assert.ok(!/animation|transition|@keyframes/.test(css))
  assert.match(css, /@media print \{ \.card\.dong-bubble \{ display: none; \} \}/)
})
