// comply C8 (item 15, keyboard): pop-ups trap Tab and give focus back, a skip link exists, nothing is mouse-only, no focus line is removed without a replacement.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { isTabbable, nextTarget } from '../lib/dialogFocus.js'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const walk = (dir, ext, out = []) => {
  for (const f of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
    if (f.name === 'test' || f.name === 'node_modules') continue
    if (f.isDirectory()) walk(`${dir}${f.name}/`, ext, out)
    else if (f.name.endsWith(ext)) out.push(`${dir}${f.name}`)
  }
  return out
}

test('Tab wraps from the last control to the first, Shift+Tab from the first to the last, the middle is left to the browser', () => {
  const [a, b, c] = [{}, {}, {}]
  const items = [a, b, c]
  assert.equal(nextTarget(items, c, false), a)
  assert.equal(nextTarget(items, a, true), c)
  assert.equal(nextTarget(items, b, false), undefined)
  assert.equal(nextTarget(items, b, true), undefined)
  assert.equal(nextTarget(items, a, false), undefined)
  assert.equal(nextTarget(items, c, true), undefined)
})

test('when focus is outside the pop-up (or on its box), Tab goes to the first control and Shift+Tab to the last; with no control Tab is held', () => {
  const [a, b] = [{}, {}]
  const outside = {}
  assert.equal(nextTarget([a, b], outside, false), a)
  assert.equal(nextTarget([a, b], outside, true), b)
  assert.equal(nextTarget([], outside, false), null)
  assert.equal(nextTarget([a], a, false), a) // one control: Tab stays on it
  assert.equal(nextTarget([a], a, true), a)
})

test('isTabbable skips disabled, hidden, tabindex -1 and display:none elements', () => {
  const ok = { getAttribute: () => null, closest: () => null, getClientRects: () => [1] }
  assert.equal(isTabbable(ok), true)
  assert.equal(isTabbable({ ...ok, disabled: true }), false)
  assert.equal(isTabbable({ ...ok, hidden: true }), false)
  assert.equal(isTabbable({ ...ok, type: 'hidden' }), false)
  assert.equal(isTabbable({ ...ok, getAttribute: () => '-1' }), false)
  assert.equal(isTabbable({ ...ok, closest: () => ({}) }), false)
  assert.equal(isTabbable({ ...ok, getClientRects: () => [] }), false)
  assert.equal(isTabbable(null), false)
})

test('every pop-up (Modal and the Legal gate) uses the focus hook and its box can take focus', () => {
  for (const f of ['../components/Modal.jsx', '../components/LegalGate.jsx']) {
    const s = read(f)
    assert.match(s, /useDialogFocus\(box\)/, f)
    assert.match(s, /ref=\{box\} tabIndex=\{-1\}/, f)
  }
  const dialogs = walk('../', '.jsx').filter((f) => /role="dialog"/.test(read(f)))
  assert.deepEqual(dialogs.sort(), ['../components/LegalGate.jsx', '../components/Modal.jsx', '../picker/group/GroupSkinOverlay.jsx', '../picker/pick/SkinOverlay.jsx'], 'a new pop-up outside Modal needs the focus hook too')
  // The Random Picker skin overlay is a dialog over the stage: it uses the same hook and its box can take focus.
  assert.match(read('../picker/pick/SkinOverlay.jsx'), /useDialogFocus\(box\)/)
  assert.match(read('../picker/pick/SkinOverlay.jsx'), /ref=\{box\} tabIndex=\{-1\}/)
  assert.match(read('../picker/group/GroupSkinOverlay.jsx'), /useDialogFocus\(box\)/)
  assert.match(read('../picker/group/GroupSkinOverlay.jsx'), /ref=\{box\} tabIndex=\{-1\}/)
})

test('skip link is the first thing in the shell, points at the main area, and is translated', () => {
  const app = read('../App.jsx')
  assert.ok(app.indexOf('className="skip-link"') > 0 && app.indexOf('className="skip-link"') < app.indexOf('<Sidebar'))
  assert.match(app, /<main className="main" id="main" tabIndex=\{-1\}/)
  assert.match(read('../lib/lang.js'), /'Skip to main content': '[^']+'/)
  const css = read('../depth.css')
  assert.match(css, /\.skip-link:focus \{ transform: none; \}/)
  assert.match(css, /@media print \{ \.skip-link \{ display: none; \} \}/)
})

// Brace-aware scan of opening tags: a clickable div/span/li/td/img/svg needs a role, a tabIndex or a key handler (or is a hidden backdrop).
function mouseOnly(file) {
  const s = read(file)
  const bad = []
  for (const m of s.matchAll(/<(div|span|li|td|tr|p|img|svg|section|article)\b/g)) {
    let k = m.index + m[0].length
    let depth = 0
    while (k < s.length) {
      const c = s[k]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
      k++
    }
    const tag = s.slice(m.index, k)
    if (/\bonClick\b/.test(tag) && !/role=|onKeyDown|tabIndex|aria-hidden="true"/.test(tag)) bad.push(`${file}:${s.slice(0, m.index).split('\n').length}`)
  }
  return bad
}
test('no click works only with the mouse: every clickable non-button has a role, tabIndex, key handler, or is a hidden backdrop', () => {
  const all = walk('../', '.jsx').flatMap(mouseOnly)
  assert.deepEqual(all, [])
})

test('no rule removes the focus line without a replacement (allowed: the boxes focused by script and the search wrapper, which draws a ring on :focus-within)', () => {
  const allowed = [/^\.search input:focus/, /^\.main:focus, \.modal:focus/, /^\.field input:focus/]
  const bad = []
  for (const f of walk('../', '.css')) {
    for (const [i, line] of read(f).split('\n').entries()) {
      if (/outline:\s*(none|0)\b/.test(line) && !allowed.some((re) => re.test(line.trim()))) bad.push(`${f}:${i + 1} ${line.trim().slice(0, 80)}`)
    }
  }
  assert.deepEqual(bad, [])
})

// comply C8b: the phone drawer uses the same rules and is wired into the Sidebar.
test('drawer: Sidebar uses useDrawerFocus on its aside; the hook uses the pop-up rules and goes inert when closed', async () => {
  const fs = await import('node:fs'), path = await import('node:path'), { fileURLToPath } = await import('node:url')
  const here = path.dirname(fileURLToPath(import.meta.url))
  const side = fs.readFileSync(path.join(here, '..', 'components', 'Sidebar.jsx'), 'utf8')
  assert.match(side, /useDrawerFocus\(side, open\)/)
  assert.match(side, /<aside ref=\{side\}/)
  const hook = fs.readFileSync(path.join(here, '..', 'components', 'useDrawerFocus.js'), 'utf8')
  assert.match(hook, /nextTarget\(tabbables\(el\)/)
  assert.match(hook, /setAttribute\('inert'/)
  assert.match(hook, /max-width: 860px/)
})
