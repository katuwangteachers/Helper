import test from 'node:test'
import assert from 'node:assert/strict'
import { fitBubbles, readBubbles } from '../lib/read.js'
import { PX_MM } from '../lib/scan.js'

// a clean pretend sheet: 6 columns x 10 rows of rings with a given pitch / radius, drawn on white at 6 px per mm
function draw(W, H, pitchX, pitchY, r, x0, y0) {
  const w = Math.round(W * PX_MM), h = Math.round(H * PX_MM), data = new Uint8ClampedArray(w * h).fill(255)
  const bubbles = []
  for (let c = 0; c < 4; c++) for (let i = 0; i < 10; i++) bubbles.push({ n: c * 10 + i + 1, tag: 'A', x: x0 + c * pitchX, y: y0 + i * pitchY, r })
  for (const b of bubbles) for (let a = 0; a < 720; a++) { const t = a * Math.PI / 360; for (const rr of [r - 0.1, r, r + 0.1]) { const x = Math.round((b.x + Math.cos(t) * rr) * PX_MM), y = Math.round((b.y + Math.sin(t) * rr) * PX_MM); if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = 40 } }
  return { rect: { data, width: w, height: h }, bubbles }
}
const layout = (pitchY, r, x0 = 30, y0 = 60) => { const out = []; for (let c = 0; c < 4; c++) for (let i = 0; i < 10; i++) out.push({ n: c * 10 + i + 1, tag: 'A', x: x0 + c * 40, y: y0 + i * pitchY, r }); return out }

test('the bubble size is found from the picture, among the sizes that could have been printed', () => {
  const { rect } = draw(210, 297, 40, 7.2, 2.5, 30, 60)
  const fit = fitBubbles(rect, [{ key: 1, bubbles: layout(6, 2.1) }, { key: 1.2, bubbles: layout(7.2, 2.5) }, { key: 1.4, bubbles: layout(8.4, 2.9) }])
  assert.equal(fit.key, 1.2)
  assert.ok(readBubbles(rect, fit.bubbles).match > 0.9)
})

test('a header a few mm higher or lower is moved into place', () => {
  const { rect } = draw(210, 297, 40, 7.2, 2.5, 30, 64)
  const fit = fitBubbles(rect, [{ key: 1.2, bubbles: layout(7.2, 2.5, 30, 60) }])
  assert.equal(fit.dy, 4)
  assert.ok(readBubbles(rect, fit.bubbles).match > 0.9)
})

// s-fix: a small-bubble sheet has rows only ~5 mm apart, and the header letters above a column look like one more row of rings.
// Moving the layout by exactly one row then fits as well as the true place, and the whole grid used to land one row too high.
test('header letters above a column do not pull the layout one row up', () => {
  const pitch = 5, r = 2.0
  const { rect } = draw(210, 297, 40, pitch, r, 30, 60)
  // the header letters of every column: one more ring-like row just above the first row
  const w = rect.width
  for (let c = 0; c < 4; c++) for (let a = 0; a < 720; a++) { const t = a * Math.PI / 360; for (const rr of [r - 0.1, r, r + 0.1]) { const x = Math.round((30 + c * 40 + Math.cos(t) * rr) * PX_MM), y = Math.round((60 - pitch + Math.sin(t) * rr) * PX_MM); rect.data[y * w + x] = 40 } }
  const fit = fitBubbles(rect, [{ key: 1, bubbles: layout(pitch, r, 30, 60) }])
  assert.ok(Math.abs(fit.dy) < 0.5, `moved ${fit.dy} mm, about a whole row`)
  const read = readBubbles(rect, fit.bubbles)
  assert.ok(read.reads.every((x) => x.ring), 'every bubble sits on its own ring')
})
test('a header 4 mm off is still moved into place on a tall row pitch', () => {
  const { rect } = draw(210, 297, 40, 7.2, 2.5, 30, 64)
  const fit = fitBubbles(rect, [{ key: 1.2, bubbles: layout(7.2, 2.5, 30, 60) }])
  assert.equal(fit.dy, 4) // 4 mm is more than 0.45 of a 7.2 mm row only when it is clearly the better place: it is
})

// the printed header is a whole row (or more) off the layout built now (letterhead lines changed after printing), with header letters above the columns
test('a layout one row higher than the printed sheet is moved down by that row, not left one row off', () => {
  for (const off of [7.2, -7.2, 8.4]) {
    const { rect } = draw(210, 297, 40, 7.2, 2.5, 30, 60 + off)
    const w = rect.width
    for (let c = 0; c < 4; c++) for (let a = 0; a < 360; a++) for (let q = 0; q < 8; q++) { const x = Math.round((30 + c * 40 + Math.cos(a * Math.PI / 180) * q * 0.3) * PX_MM), y = Math.round((60 + off - 7.2 + Math.sin(a * Math.PI / 180) * q * 0.3) * PX_MM); rect.data[y * w + x] = 40 } // a letter is solid ink
    const fit = fitBubbles(rect, [{ key: 1.2, bubbles: layout(7.2, 2.5, 30, 60) }])
    assert.ok(Math.abs(fit.dy - off) <= 0.3, `printed ${off} mm lower, fitted ${fit.dy}`)
    assert.ok(readBubbles(rect, fit.bubbles).match > 0.9)
  }
})

// printed rows closer or farther apart than the layout built now: rings fit at the top of a column but are a whole row off at the bottom
test('each block is fitted on its own, so a layout with another row spacing still lands on every ring', () => {
  for (const [printed, built] of [[7.2, 7.9], [7.2, 6.6], [6, 6.7]]) {
    const { rect } = draw(210, 297, 40, printed, 2.5, 30, 60)
    const fit = fitBubbles(rect, [{ key: 1.2, bubbles: layout(built, 2.5, 30, 60) }])
    const read = readBubbles(rect, fit.bubbles)
    assert.ok(read.reads.every((x) => x.ring), `printed ${printed}, built ${built}: a bubble is off its ring`)
    const off = fit.bubbles.filter((b, i) => Math.abs(b.y - (60 + ((b.n - 1) % 10) * printed)) > 0.5).length
    assert.equal(off, 0, `printed ${printed}, built ${built}: ${off} bubbles off by more than 0.5 mm`)
  }
})
