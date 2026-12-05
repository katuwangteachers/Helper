// Consolidator S1: the menu, the first link (Test Results) and the empty page.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PAGES, TOOLS, toolOf, headOf, isPage } from '../nav.js'
import { makeT } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('Consolidator is a tool whose first link is Test Results', () => {
  const c = TOOLS.find((t) => t.id === 'consolidator')
  assert.ok(c); assert.equal(c.name, 'Consolidator'); assert.deepEqual(c.steps, ['consolidate-results'])
  assert.ok(isPage('consolidate-results')); assert.equal(PAGES['consolidate-results'].label, 'Test Results')
  assert.equal(toolOf('consolidate-results').id, 'consolidator')
  const icons = rd('components/Icons.jsx') // a .jsx file cannot be imported here: the icon must be in both maps (the line and the accent)
  assert.equal((icons.match(new RegExp(`^  ${c.icon}: '`, 'gm')) || []).length, 2, 'the icon is drawn')
})
test('the Test Checker keeps its four steps and its step bar; the Consolidator has no step bar', () => {
  assert.deepEqual(TOOLS.find((t) => t.id === 'checker').steps, ['test', 'print', 'check', 'results'])
  assert.ok(!TOOLS.find((t) => t.id === 'checker').noStepBar); assert.equal(TOOLS.find((t) => t.id === 'consolidator').noStepBar, true)
  assert.match(rd('components/PageHeader.jsx'), /noStepBar/)
})
test('the page opens from the menu route and the top header says Home / Consolidator', () => {
  assert.match(rd('App.jsx'), /page === 'consolidate-results'\) view = hasFeature\(license, 'consolidator'\) \? <ConsolidatePage/)
  const h = headOf('consolidate-results'); assert.deepEqual(h.crumbs.map((x) => x.label), ['Home', 'Consolidator']); assert.equal(h.title, 'Consolidate test results')
  assert.equal(headOf('consolidate-results', makeT('fil')).crumbs[1].label, 'Tagapagsama')
})
test('the page reuses the shared styles and has Filipino lines for its text', async () => {
  const src = rd('pages/ConsolidatePage.jsx')
  assert.match(src, /card empty-state/); assert.match(src, /resultsPage\.css/)
  const t = makeT('fil')
  for (const m of src.matchAll(/tr\('([^']+)'\)/g)) assert.notEqual(t(m[1]), m[1], m[1])
})
