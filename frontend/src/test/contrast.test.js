// brandtheme S1: the colours in styles.css must stay readable (WCAG AA) in both themes. Reads the real file.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
const block = (start) => { const i = css.indexOf(start); return css.slice(i, css.indexOf('\n}', i)) }
const vars = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const light = vars(block(':root {'))
const dark = { ...light, ...vars(block(":root[data-theme='dark']")) }

const hex = (theme, name, depth = 0) => {
  const v = theme[name]
  assert.ok(v, `--${name} missing`)
  const ref = /^var\(--([\w-]+)\)$/.exec(v)
  if (ref && depth < 4) return hex(theme, ref[1], depth + 1)
  assert.match(v, /^#[0-9A-Fa-f]{6}$/, `--${name} is not a plain hex colour: ${v}`)
  return v
}
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

// [text, background, minimum ratio]. 4.5 = normal text, 3 = large text or a thin graphic.
const PAIRS = [
  ['ink', 'bg', 4.5], ['ink', 'surface', 4.5], ['ink-soft', 'surface', 4.5], ['ink-soft', 'bg', 4.5],
  ['accent-ink', 'accent', 4.5],          // button text on gold
  ['accent-text', 'surface', 4.5], ['accent-text', 'bg', 4.5], // gold links and labels
  ['good-ink', 'good', 4.5],              // done / ok badges
  ['side-strong', 'side', 4.5], ['side-ink', 'side', 4.5],
  ['pencil', 'side', 4.5],                // gold subtitle on slate (TEACHER'S COMPANION)
  ['red', 'bg', 4.5], ['red', 'surface', 4.5], ['red', 'surface-2', 4.5], // comply C7: red is used as text (errors, warnings)
  ['red-ink', 'red', 4.5],                // text on a red fill (danger buttons)
  ['gold', 'bg', 1.8],                    // gold alone is only ever a fill or a ring, never text
]
for (const [name, theme] of [['light', light], ['dark', dark]]) {
  test(`contrast ${name}`, () => {
    for (const [fg, bg, min] of PAIRS) {
      const r = ratio(hex(theme, fg), hex(theme, bg))
      assert.ok(r >= min, `${name}: --${fg} on --${bg} is ${r.toFixed(2)}, needs ${min}`)
    }
  })
}
test('motion tokens exist and reduced motion zeroes them', () => {
  for (const k of ['ease', 'dur-fast', 'dur', 'dur-slow']) assert.ok(light[k], `--${k}`)
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*:root \{ --dur-fast: 0s; --dur: 0s; --dur-slow: 0s; \}/)
})

// depth plan D1: the depth tokens (depth.css) stay readable and consistent in both themes.
const dcss = readFileSync(new URL('../depth.css', import.meta.url), 'utf8')
const dblock = (start) => { const i = dcss.indexOf(start); return dcss.slice(i, dcss.indexOf('\n}', i)) }
const dlight = { ...light, ...vars(dblock(':root {')) }
const ddark = { ...dark, ...vars(dblock(":root[data-theme='dark']")) }
for (const [name, theme] of [['light', dlight], ['dark', ddark]]) {
  test(`depth tokens ${name}: field edges are 3:1 against what is around them, and every level exists`, () => {
    for (const around of ['surface', 'surface-2', 'sunk']) {
      const r = ratio(hex(theme, 'line-field'), hex(theme, around))
      assert.ok(r >= 3, `${name}: --line-field on --${around} is ${r.toFixed(2)}, needs 3`)
    }
    assert.ok(ratio(hex(theme, 'line-field-hover'), hex(theme, 'surface')) >= ratio(hex(theme, 'line-field'), hex(theme, 'surface')))
    for (const k of ['line-soft', 'line-card', 'sunk', 'hl', 'inset', 'e1', 'e2', 'e3']) assert.ok(theme[k], `--${k}`)
    assert.equal(theme.shadow, 'var(--e1)')
  })
}
test('depth: no glow or gradient page, print drops the shadows', () => {
  assert.ok(!/radial-gradient|linear-gradient/.test(dcss.replace(/\/\*[^]*?\*\//g, '')))
  assert.match(dcss, /@media print \{[^}]*box-shadow: none/)
})
test('depth D2: the side panel shadow is desktop only (phones keep their drawer), active item and bar are raised, print is flat', () => {
  const desk = /@media \(min-width: 861px\) \{[^}]*\.sidebar \{[^}]*box-shadow/.test(dcss)
  assert.ok(desk)
  assert.match(dcss, /\.nav-item\[aria-current='page'\] \{ box-shadow: var\(--side-raise\)/)
  assert.match(dcss, /\.topbar \{[^}]*box-shadow/)
  assert.match(dcss, /@media print \{[^}]*\.sidebar[^}]*box-shadow: none/)
  for (const k of ['side-cast', 'side-edge', 'side-raise']) assert.ok(dlight[k] || /--side-cast/.test(dcss), k)
})
test('depth D3: gold focus edge is 3:1, rings are plain (no blurred glow), keys press down, reduced motion keeps keys still, print is flat', () => {
  for (const [name, theme] of [['light', dlight], ['dark', ddark]]) {
    assert.ok(ratio(hex(theme, 'edge-gold'), hex(theme, 'surface')) >= 3, `${name}: --edge-gold on surface`)
    assert.ok(theme.ring && theme.chev, name)
  }
  assert.ok(!/--gold-glow/.test(dcss))
  assert.match(dcss, /0 0 0 3px var\(--ring\)/)
  assert.match(dcss, /\.btn:active:not\(:disabled\) \{ transform: translateY\(1px\)/)
  assert.match(dcss, /prefers-reduced-motion: reduce\) \{ \.btn:hover:not\(:disabled\), \.btn:active:not\(:disabled\) \{ transform: none/)
  assert.match(dcss, /@media print \{[^}]*\.btn[^}]*box-shadow: none/)
})

// depth D4: section headings in long forms use the soft divider token, a plain rule only (no chips, fills or gradients)
test('depth D4: form section headings are a plain rule on --line-soft', () => {
  const d = readFileSync(new URL('../depth.css', import.meta.url), 'utf8')
  const rule = /\.form h3:not\(:first-child\)[^{]*\{([^}]*)\}/.exec(d)
  assert.ok(rule, 'D4 heading rule missing')
  assert.match(rule[1], /border-top:\s*1px solid var\(--line-soft\)/)
  assert.doesNotMatch(rule[1], /gradient|background|box-shadow|border-radius/)
})

test('depth D4: the Parts block has an add bar and a header on every part', () => {
  const d = readFileSync(new URL('../depth.css', import.meta.url), 'utf8')
  assert.match(d, /\.add-part \{[^}]*dashed/)
  const page = readFileSync(new URL('../components/PartsEditor.jsx', import.meta.url), 'utf8') // the parts moved into a pop-up (s12)
  assert.match(page, /<div className="part-head">/)
  assert.doesNotMatch(page, /parts\.length > 1 && \(<div className="part-head">/)
})

test('depth D5: tables and tabs use tokens only, with no glow or gradient', () => {
  const d = readFileSync(new URL('../depth.css', import.meta.url), 'utf8')
  const b = d.slice(d.indexOf('D5: tables and tabs'), d.indexOf('@media print'))
  assert.ok(b.includes('var(--sunk)') && b.includes('var(--line-soft)') && b.includes('--row-hover'))
  assert.doesNotMatch(b, /gradient/)
  assert.doesNotMatch(b, /rgba\(212,\s*175,\s*55/)   // no gold glow
  assert.match(d, /@media print \{[^}]*\.ecr-table th\.ecr-name[^}]*box-shadow: none/)
})

// comply C7: the keyboard focus line and the field edges, measured on every surface they can sit on, both themes.
for (const [name, theme] of [['light', dlight], ['dark', ddark]]) {
  test(`comply C7 ${name}: focus line (--edge-gold) is 3:1 on the page, cards, wells and the side panel; red is readable on wells`, () => {
    for (const around of ['bg', 'surface', 'surface-2', 'sunk', 'side']) {
      const r = ratio(hex(theme, 'edge-gold'), hex(theme, around))
      assert.ok(r >= 3, `${name}: --edge-gold on --${around} is ${r.toFixed(2)}, needs 3`)
    }
    for (const around of ['bg', 'surface', 'surface-2', 'sunk']) {
      const f = ratio(hex(theme, 'line-field'), hex(theme, around))
      assert.ok(f >= 3, `${name}: --line-field on --${around} is ${f.toFixed(2)}, needs 3`)
    }
    const red = ratio(hex(theme, 'red'), hex(theme, 'sunk'))
    assert.ok(red >= 4.5, `${name}: --red on --sunk is ${red.toFixed(2)}`)
  })
}
test('comply C7: the focus line uses the darker gold edge, and danger buttons use --red-ink (not white) for their text', () => {
  assert.match(dcss, /:focus-visible \{ outline-color: var\(--edge-gold\); \}/)
  const files = ['../components/importSheet.css', '../pages/recordPage.css', '../pages/attendancePage.css', '../pages/checkPage.css']
  for (const f of files) {
    const txt = readFileSync(new URL(f, import.meta.url), 'utf8')
    const bad = txt.split('\n').filter((l) => /:focus/.test(l) && /outline[^;]*var\(--pencil/.test(l))
    assert.deepEqual(bad, [], `${f}: a focus rule still uses the pale gold`)
  }
  for (const line of css.split('\n').filter((l) => /background: var\(--red\)/.test(l) && /\.(btn|fab|rbtn)\b/.test(l))) {
    assert.ok(!/color: #fff/i.test(line), `white text on red: ${line.trim()}`)
  }
})
