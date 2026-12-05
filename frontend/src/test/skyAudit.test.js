// sky S9: audit of the sign-in sky. Contrast of the clock text on every mood's sky, only cheap properties move, and where the sun and moon can
// pass behind the clock. Pure source checks (no browser): what they cannot see is listed in todo.md "Still to check by eye".
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { skyAt } from '../lib/skyScene.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const css = rd('../components/loginScene.css')
const lum = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0) }
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const BLOCKS = {
  day: css.match(/\.auth-stage \{([^}]*)\}/)[1],
  dawn: css.match(/data-mood='dawn'\] \{([^}]*)\}/)[1],
  golden: css.match(/data-mood='golden'\] \{([^}]*)\}/)[1],
  night: css.match(/data-mood='night'\],\s*:root\[data-theme='dark'\] \.auth-stage \{([^}]*)\}/)[1],
}
const tok = (mood, k) => (BLOCKS[mood].match(new RegExp(`--scene-${k}:\\s*(#[0-9A-Fa-f]{6})`)) || BLOCKS.day.match(new RegExp(`--scene-${k}:\\s*(#[0-9A-Fa-f]{6})`)))[1]

test('contrast: the clock text (ink, ink-soft, accent) is at least 4.5:1 on the top and the bottom of the sky in every mood', () => {
  const low = []
  for (const mood of Object.keys(BLOCKS)) for (const t of ['ink', 'ink-soft', 'accent']) for (const bg of ['sky-top', 'sky-bot']) {
    const r = ratio(tok(mood, t), tok(mood, bg)); if (r < 4.5) low.push(`${mood} ${t} on ${bg}: ${r.toFixed(2)}`)
  }
  assert.deepEqual(low, [])
})

test('contrast: dark theme uses the night palette, so its text is tested by the night block', () => {
  assert.match(css, /data-mood='night'\],\s*:root\[data-theme='dark'\] \.auth-stage \{/)
})

test('contrast: the sun body never makes the day-mood text unreadable if it passes behind it (day only; dawn and golden suns stay low)', () => {
  for (const t of ['ink', 'ink-soft', 'accent']) assert.ok(ratio(tok('day', t), tok('day', 'sun')) >= 4.5, t)
})

test('motion: the sun and moon only move by transform and opacity, and every switch that stops motion covers them', () => {
  const m = rd('../components/authMotion.css'), fx = rd('../effects.css')
  const lines = m.split('\n').filter((l) => /^\.ls-(sun|moon) \{ transition/.test(l))
  assert.equal(lines.length, 2)
  for (const l of lines) assert.deepEqual([...l.matchAll(/transition:([^;]*)/g)][0][1].split(',').map((p) => p.trim().split(/\s+/)[0]), ['transform', 'opacity'])
  assert.match(m, /data-calm='on'\] \*[\s\S]*transition: none !important/); assert.match(fx, /data-effects='off'\] \*[\s\S]*transition: none !important/)
  assert.match(m, /prefers-reduced-motion: reduce\) \{ \.auth-stage \*[\s\S]*transition: none/)
})

// where the clock is: top left, 16 px down, padding clamp(16px, 3.5vw, 44px), about 300 x 165 px (authStage.css); it is hidden at 1000 px wide or less.
test('overlap: at common window sizes from 1100 px wide the moon never passes behind the clock at night, in any season', () => {
  const sizes = [[1100, 700], [1152, 864], [1280, 720], [1280, 800], [1280, 1024], [1366, 768], [1440, 900], [1600, 1200], [1920, 1080], [2560, 1080]]
  const days = [[2026, 12, 5], [2026, 12, 16], [2026, 12, 24], [2027, 3, 20], [2027, 6, 21], [2027, 9, 23]]
  const hits = []
  for (const [W, H] of sizes) {
    const s = Math.max(W / 1600, H / 900), ox = (W - 1600 * s) / 2, oy = H - 900 * s, pad = Math.min(44, Math.max(16, 0.035 * W))
    const box = { x0: pad, x1: pad + 300, y0: 16, y1: 181 }
    for (const [y, mo, d] of days) for (let mi = 0; mi < 1440; mi += 10) {
      const k = skyAt(new Date(Date.UTC(y, mo - 1, d, 0, mi) - 8 * 3600000))
      if (!k.moon.up || k.moon.opacity < 0.2 || k.mood !== 'night') continue
      const cx = k.moon.x * s + ox, cy = k.moon.y * s + oy
      const nx = Math.max(box.x0, Math.min(cx, box.x1)), ny = Math.max(box.y0, Math.min(cy, box.y1))
      if ((cx - nx) ** 2 + (cy - ny) ** 2 < (54 * s) ** 2) hits.push(`${W}x${H} ${y}-${mo}-${d} min ${mi}`)
    }
  }
  assert.deepEqual(hits, [])
})
