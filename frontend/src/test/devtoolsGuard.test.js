// devtools guard: which keys are blocked, when the size check applies, and that it installs and cleans up.
import test from 'node:test'
import assert from 'node:assert/strict'
import { GUARD_BLOCKED_KEYS, panelLooksOpen, sizeCheckApplies, installDevtoolsGuard } from '../lib/devtoolsGuard.js'

const key = (key, o = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o })

test('blocked keys: F12, Ctrl/Cmd+Shift+I/J/C, Cmd+Option+I/J/U/C, Ctrl/Cmd+U', () => {
  for (const e of [key('F12'), key('I', { ctrlKey: true, shiftKey: true }), key('j', { metaKey: true, shiftKey: true }), key('C', { ctrlKey: true, shiftKey: true }),
    key('u', { ctrlKey: true }), key('U', { metaKey: true }), key('i', { metaKey: true, altKey: true })]) assert.equal(GUARD_BLOCKED_KEYS(e), true, JSON.stringify(e))
})

test('normal shortcuts stay free: copy, paste, zoom, find, print, save, plain letters', () => {
  for (const e of [key('c', { ctrlKey: true }), key('v', { ctrlKey: true }), key('+', { ctrlKey: true }), key('-', { ctrlKey: true }), key('0', { ctrlKey: true }),
    key('f', { ctrlKey: true }), key('p', { ctrlKey: true }), key('s', { ctrlKey: true }), key('i'), key('u'), key('F11'), key('I', { shiftKey: true })]) assert.equal(GUARD_BLOCKED_KEYS(e), false, JSON.stringify(e))
})

test('a docked panel is a big gap between the window and the page; a title bar or scroll bar is not', () => {
  assert.equal(panelLooksOpen({ outerWidth: 1920, innerWidth: 1905, outerHeight: 1040, innerHeight: 960 }), false)
  assert.equal(panelLooksOpen({ outerWidth: 1920, innerWidth: 1500, outerHeight: 1040, innerHeight: 960 }), true)
  assert.equal(panelLooksOpen({ outerWidth: 1920, innerWidth: 1905, outerHeight: 1040, innerHeight: 600 }), true)
})

test('the size check is skipped on phones and while the page is zoomed', () => {
  const w = (coarse, dpr) => ({ matchMedia: () => ({ matches: coarse }), devicePixelRatio: dpr })
  assert.equal(sizeCheckApplies(w(false, 1), 1), true)
  assert.equal(sizeCheckApplies(w(true, 1), 1), false)
  assert.equal(sizeCheckApplies(w(false, 1.5), 1), false)
})

function fakeEnv({ panel = false } = {}) {
  const listeners = {}, body = [], timers = []
  const doc = {
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f) }, removeEventListener: (t, f) => { listeners[t] = (listeners[t] || []).filter((x) => x !== f) },
    createElement: () => ({ setAttribute() {}, style: {}, remove() { body.splice(body.indexOf(this), 1) } }), body: { appendChild: (n) => body.push(n) },
  }
  const win = { devicePixelRatio: 1, matchMedia: () => ({ matches: false }), outerWidth: 1920, innerWidth: panel ? 1400 : 1910, outerHeight: 1040, innerHeight: 960,
    setInterval: (f) => { timers.push(f); return timers.length }, clearInterval: () => { timers.length = 0 } }
  return { win, doc, listeners, body, timers }
}

test('installed: blocks F12 and right-click, lets text fields keep the menu, covers the page after two checks, and removes everything', () => {
  const { win, doc, listeners, body, timers } = fakeEnv({ panel: true })
  const off = installDevtoolsGuard(win, doc, () => false)
  let stopped = 0
  listeners.keydown[0]({ ...key('F12'), preventDefault: () => stopped++, stopPropagation() {} }); assert.equal(stopped, 1)
  let menu = 0
  listeners.contextmenu[0]({ target: { closest: () => null }, preventDefault: () => menu++ }); assert.equal(menu, 1)
  listeners.contextmenu[0]({ target: { closest: () => ({}) }, preventDefault: () => menu++ }); assert.equal(menu, 1)
  timers[0](); assert.equal(body.length, 0); timers[0](); assert.equal(body.length, 1)
  off(); assert.equal(body.length, 0); assert.equal((listeners.keydown || []).length, 0)
})

test('exempt (dev mode): nothing is blocked and nothing is covered', () => {
  const { win, doc, listeners, body, timers } = fakeEnv({ panel: true })
  installDevtoolsGuard(win, doc, () => true)
  let stopped = 0
  listeners.keydown[0]({ ...key('F12'), preventDefault: () => stopped++, stopPropagation() {} }); assert.equal(stopped, 0)
  timers[0](); timers[0](); assert.equal(body.length, 0)
})
