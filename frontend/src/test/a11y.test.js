// comply C6 (item 13): alt text and names. Reads the source, so it runs in Node without a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { FIL } from '../lib/lang.js'

const root = new URL('..', import.meta.url).pathname
const jsx = []
const walk = (d) => { for (const f of readdirSync(d)) { if (f === 'test' || f === 'node_modules') continue; const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.jsx$/.test(f) && jsx.push(p) } }
walk(root)
const rel = (p) => p.slice(root.length)

// the end of an opening tag, skipping > inside {...} and quotes
const tagEnd = (s, i) => {
  let depth = 0, q = null
  for (; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === q && s[i - 1] !== '\\') q = null } else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '{') depth++
    else if (c === '}') depth--
    else if (c === '>' && depth === 0) return i
  }
  return -1
}
const tags = (src, name) => [...src.matchAll(new RegExp(`<${name}\\b`, 'g'))].map((m) => ({ at: m.index, text: src.slice(m.index, tagEnd(src, m.index + m[0].length) + 1) }))

test('every <img> has an alt attribute (empty only for pictures that sit beside their own text)', () => {
  let n = 0
  for (const f of jsx) {
    const src = readFileSync(f, 'utf8')
    for (const t of tags(src, 'img')) { n++; assert.match(t.text, /\balt=/, `${rel(f)}: <img> without alt`) }
  }
  assert.ok(n >= 10)
})

test('informative pictures have translated alt text', () => {
  const read = (p) => readFileSync(join(root, p), 'utf8')
  assert.match(read('components/CheckedPrintDialog.jsx'), /alt=\{tr\('Checked answer sheet'\)\}/)
  assert.match(read('components/CornerDialog.jsx'), /alt=\{tr\('The photo of the answer sheet'\)\}/)
  assert.match(read('components/ImportSheetDialog.jsx'), /alt=\{tr\('The imported answer sheet'\)\}/)
  assert.match(read('pages/SchoolPage.jsx'), /alt=\{t\('School logo'\)\}/)
})

test('every <svg> is hidden from screen readers or has a role and a name (or sits in a hidden box)', () => {
  const inHiddenBox = new Set(['components/HeartbeatDivider.jsx', 'components/AboutDialog.jsx', 'pages/HomePage.jsx']) // wrapped in an aria-hidden element
  for (const f of jsx) {
    const src = readFileSync(f, 'utf8')
    for (const t of tags(src, 'svg')) {
      const ok = /aria-hidden/.test(t.text) || (/role="img"/.test(t.text) && /aria-label=/.test(t.text)) || inHiddenBox.has(rel(f))
      assert.ok(ok, `${rel(f)}: <svg> is neither hidden nor named: ${t.text.slice(0, 80)}`)
    }
  }
  for (const f of ['components/HeartbeatDivider.jsx', 'components/AboutDialog.jsx', 'pages/HomePage.jsx']) {
    assert.match(readFileSync(join(root, f), 'utf8'), /aria-hidden="true"/, f)
  }
})

test('the sheet previews take a translated name, with an English default', () => {
  const svg = readFileSync(join(root, 'components/SheetSvg.jsx'), 'utf8')
  assert.match(svg, /label \|\| `Answer sheet page/)
  assert.match(svg, /label \|\| 'Printed page'/)
  const print = readFileSync(join(root, 'pages/PrintPage.jsx'), 'utf8')
  assert.equal([...print.matchAll(/<(SheetSvg|PageSvg)\b[^>]*label=\{/g)].length, 3)
  for (const k of ['Answer sheet page', 'Printed page', 'Checked answer sheet']) assert.ok(FIL[k], `no Filipino line for "${k}"`)
})

test('icon-only buttons are named: IconBtn always sets aria-label and title, every <IconBtn> passes label', () => {
  assert.match(readFileSync(join(root, 'components/IconBtn.jsx'), 'utf8'), /title=\{label\} aria-label=\{label\}/)
  let n = 0
  for (const f of jsx) {
    const src = readFileSync(f, 'utf8')
    for (const t of tags(src, 'IconBtn')) { n++; assert.match(t.text, /\blabel=/, `${rel(f)}: <IconBtn> without label`) }
  }
  assert.ok(n >= 10)
})

test('a <button> that holds only an icon has an aria-label or title', () => {
  for (const f of jsx) {
    const src = readFileSync(f, 'utf8')
    for (const t of tags(src, 'button')) {
      const close = src.indexOf('</button>', t.at)
      const body = src.slice(t.at + t.text.length, close)
      const plain = body.replace(/<Icon[^>]*\/>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/\{[^{}]*\}/g, '').replace(/<[^>]+>/g, '').trim()
      const hasExpr = /\{[^{}]*\}/.test(body.replace(/<Icon[^>]*\/>/g, ''))
      if (!plain && !hasExpr && /<Icon\b/.test(body)) assert.match(t.text, /aria-label|title=/, `${rel(f)}: icon-only <button> without a name`)
    }
  }
})

test('form fields without a visible label have an aria-label (the paste box); the stray file inputs are hidden from readers', () => {
  const read = (p) => readFileSync(join(root, p), 'utf8')
  assert.match(read('components/TosDialog.jsx'), /<textarea[^>]*aria-label=/)
  assert.match(read('pages/CheckPage.jsx'), /type="file"[^>]*tabIndex=\{-1\} aria-hidden="true"/)
  assert.match(read('pages/BackupPage.jsx'), /className="sr" tabIndex=\{-1\} aria-hidden="true"/)
})

test('the phone page: photo preview has alt text in both languages; every field has a label', () => {
  const dir = new URL('../../backend/app/phone_page/', import.meta.url).pathname
  let js, html
  try { js = readFileSync(join(dir, 'phone.js'), 'utf8'); html = readFileSync(join(dir, 'phone.html'), 'utf8') } catch { return } // backend folder not beside src: skip
  assert.equal([...js.matchAll(/lookAlt:/g)].length, 2)
  assert.match(js, /\$\('lookImg'\)\.alt = t\('lookAlt'\)/)
  assert.match(html, /<html lang="en">/)
  assert.match(html, /<label class="field"><span data-t="codeLabel"><\/span>\s*<input id="pin"/)
})
