import test from 'node:test'
import assert from 'node:assert/strict'
import { frameStatus, liveCameraOk } from '../lib/liveCheck.js'
import { photo, makeSheet } from './scanFx.js'

// a small camera frame (800 x 1000) of an A4 sheet; quad = the four corners in the frame
const frame = (quad, opts = {}) => photo(makeSheet('a4'), quad, 800, 1000, opts)
const BIG = [[120, 90], [690, 110], [670, 900], [100, 880]]

test('s18: a whole sheet in the frame is good', () => {
  const s = frameStatus(frame(BIG), { paper: 'a4', scale: 3 })
  assert.equal(s.level, 'good'); assert.equal(s.found, 6); assert.ok(s.dpi >= 150)
})
test('s18: no sheet in the frame says keep looking', () => {
  const s = frameStatus({ data: new Uint8ClampedArray(800 * 1000).fill(120), width: 800, height: 1000, gray: true }, { paper: 'a4' })
  assert.equal(s.level, 'none'); assert.match(s.text, /Looking for the sheet/)
})
test('s18: missing middle squares are almost, a far sheet says move closer', () => {
  const a = frameStatus(frame(BIG, { skipMid: true }), { paper: 'a4', scale: 3 })
  assert.equal(a.level, 'partial'); assert.ok(a.found < 6)
  const far = [[250, 250], [550, 260], [540, 700], [240, 690]]
  const b = frameStatus(frame(far), { paper: 'a4', scale: 3 })
  assert.equal(b.level, 'partial'); assert.match(b.text, /closer/)
})
test('s18: live camera needs a secure page and a camera', () => {
  assert.equal(liveCameraOk({ isSecureContext: true, navigator: { mediaDevices: { getUserMedia() {} } } }), true)
  assert.equal(liveCameraOk({ isSecureContext: false, navigator: { mediaDevices: { getUserMedia() {} } } }), false)
  assert.equal(liveCameraOk({ isSecureContext: true, navigator: {} }), false)
  assert.equal(liveCameraOk({}), false)
})
