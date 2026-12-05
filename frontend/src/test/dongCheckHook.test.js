// avatar A7: the Test Checker tells Dong the real numbers of its batch queue.
// React is kept thin in this project, so these tests read the page source and pin the rules the hook must keep.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../pages/CheckPage.jsx', import.meta.url), 'utf8')
const pump = src.slice(src.indexOf('const pump = async'), src.indexOf('const add = async'))

test('the page starts one count per run, with the real number of pictures waiting', () => {
  assert.match(pump, /const total = queue\.current\.length/)
  assert.match(pump, /startJob\('check', \{ total, go: showSheets \}\)/)
  assert.equal((pump.match(/startJob\(/g) || []).length, 1)
})

test('each picture, read or not, moves the count by one; the number is the page\'s own counter', () => {
  assert.match(pump, /n \+= 1/)
  assert.match(pump, /run\.step\(\{ done: n, flagged: flagged \? n : undefined \}\)/)
  assert.match(pump, /while \(n < total/)
})

test('failed counts only pictures that could not be read (checker says not ok, or the file did not open)', () => {
  assert.equal((pump.match(/failedN \+= 1/g) || []).length, 2)
  assert.match(pump, /run\.finish\(\{ failed: failedN, go: showSheets \}\)/)
  assert.match(pump, /run\.fail\(/)
})

test('a sheet is flagged only when the checker itself returned flags for it', () => {
  assert.match(pump, /flagged = \(res\.flags \|\| \[\]\)\.length > 0/)
  assert.equal((pump.match(/flagged = /g) || []).length, 2) // the false start and the checker's own answer
})

test('clearing the list or leaving the page stops the count quietly and never reports a result', () => {
  assert.match(src, /epoch\.current \+= 1; queue\.current = \[\]; clearJob\(\)/)       // unmount
  assert.match(src, /const clear = \(\) => \{ epoch\.current \+= 1; queue\.current = \[\]; clearJob\(\)/)
  assert.equal((pump.match(/mine === epoch\.current/g) || []).length, 4)
  assert.doesNotMatch(pump, /clearJob/) // the loop never clears a newer count
})

test('the button goes to a sheet that needs the teacher: not read first, then flagged, then the first read', () => {
  const fn = src.slice(src.indexOf('const showSheets'), src.indexOf('const showSheets') + 600)
  assert.ok(fn.indexOf("'fail'") < fn.indexOf('.flags'))
  assert.match(src, /data-sheet=\{x\.id\}/)
})

test('the existing progress bar stays', () => {
  assert.match(src, /<progress max=\{items\.length\}/)
})
