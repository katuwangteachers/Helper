// controls plan: buttons, fields, dropdowns and status colours come from one place. Reads the real CSS files.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const read = (p) => readFileSync(join(root, p), 'utf8')
const files = []
;(function walk(d) {
  for (const n of readdirSync(d)) {
    if (n === 'node_modules' || n === 'test') continue
    const p = join(d, n)
    if (statSync(p).isDirectory()) walk(p)
    else if (n.endsWith('.css')) files.push(p)
  }
})(root)

const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const tok = (css, theme, name) => {
  const i = css.indexOf(theme === 'dark' ? ":root[data-theme='dark'] {" : ':root {')
  const b = css.slice(i, css.indexOf('\n}', i))
  const m = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(b)
  assert.ok(m, `--${name} (${theme})`)
  return m[1]
}

test('controls.css loads after depth.css and before responsive.css', () => {
  const m = read('main.jsx')
  assert.ok(m.indexOf('depth.css') < m.indexOf('controls.css') && m.indexOf('controls.css') < m.indexOf('responsive.css'))
})

test('control radius tokens and the amber status colour exist in both themes and amber text is readable', () => {
  const d = read('depth.css'), s = read('styles.css')
  for (const t of ['--ctl-r', '--ctl-r-sm', '--ctl-r-xs', '--warn:', '--warn-text:']) assert.ok(d.includes(t), t)
  for (const theme of ['light', 'dark']) {
    const bg = tok(s, theme, 'surface') // --surface lives in styles.css
    assert.ok(ratio(tok(d, theme, 'warn-text'), bg) >= 4.5, `warn-text on surface (${theme})`)
  }
})

test('no page brings back the old green and orange palette or a local fallback colour', () => {
  const bad = []
  for (const f of files) {
    const s = readFileSync(f, 'utf8').replace(/\/\*[^]*?\*\//g, '')
    if (/47, ?93, ?80|#2f5d50|#e6961a|230, ?150, ?26|#c8553d|#d9d3c4|#cfc8b6/i.test(s)) bad.push(f.slice(root.length))
  }
  assert.deepEqual(bad, [])
})

test('status chips (good, warn, bad) are defined once, in controls.css', () => {
  const hits = files.filter((f) => /^\.chip\.(good|warn|bad)\s*\{/m.test(readFileSync(f, 'utf8'))).map((f) => f.slice(root.length))
  assert.equal(hits.length, 1)
  assert.match(hits[0], /controls\.css$/)
})

test('link-style buttons and the small key have one definition', () => {
  const defs = (re) => files.filter((f) => re.test(readFileSync(f, 'utf8'))).length
  assert.equal(defs(/^\.linklike\s*[,{]/m), 1)
  assert.equal(defs(/^\.btn\.sm\b/m), 1)
})

test('every dropdown shares the drawn arrow', () => {
  const c = read('controls.css')
  assert.match(c, /select:not\(\[multiple\], \[size\]\)[^}]*var\(--chev\)/s)
})
