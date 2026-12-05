import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qrMatrix, qrRuns } from '../lib/qr.js'

const ref = JSON.parse(readFileSync(new URL('./fx/qr-ref.json', import.meta.url), 'utf8'))

// The reference matrices were made by the Python "qrcode" package with the same version, level and mask.
for (const r of ref) {
  test(`QR matches the reference: ${r.text.slice(0, 14)}… (v${r.version}, ${r.ecc}, mask ${r.mask})`, () => {
    const m = qrMatrix(r.text, { ecc: r.ecc, mask: r.mask })
    assert.equal(m.version, r.version)
    assert.deepEqual(m.rows.map((row) => row.map((c) => (c ? '1' : '0')).join('')), r.rows)
  })
}

test('automatic mask gives a valid-looking code: finder patterns and a size that follows the version', () => {
  const m = qrMatrix('KW1.AB12CD.mkx3f9a1b2c3d.1')
  assert.equal(m.size, m.version * 4 + 17)
  for (const [x, y] of [[0, 0], [m.size - 7, 0], [0, m.size - 7]]) {
    for (let i = 0; i < 7; i++) { assert.ok(m.rows[y][x + i] && m.rows[y + 6][x + i] && m.rows[y + i][x] && m.rows[y + i][x + 6]) }
    assert.ok(m.rows[y + 3][x + 3])
    assert.ok(!m.rows[y + 1][x + 1] && !m.rows[y + 5][x + 5])
  }
})

test('too long text gives null, a longer text gets a bigger version', () => {
  assert.equal(qrMatrix('x'.repeat(300)), null)
  assert.ok(qrMatrix('x'.repeat(100)).version > qrMatrix('x'.repeat(10)).version)
})

test('runs cover exactly the dark modules', () => {
  const m = qrMatrix('hello')
  const grid = m.rows.map((r) => r.map(() => false))
  for (const r of qrRuns(m)) for (let i = 0; i < r.w; i++) { assert.equal(grid[r.y][r.x + i], false); grid[r.y][r.x + i] = true }
  assert.deepEqual(grid, m.rows)
})
