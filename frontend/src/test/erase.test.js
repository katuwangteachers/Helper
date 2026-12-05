// comply C4: "Erase all data on this device" screen and its wiring. The server rules are tested in backend/tests/test_erase.py.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ERASE_WORD, canErase } from '../lib/legal.js'
import { FIL } from '../lib/lang.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8')

test('canErase: needs a password and the exact word (spaces around it are fine, other cases are not)', () => {
  assert.equal(ERASE_WORD, 'ERASE')
  assert.equal(canErase('secret', 'ERASE'), true)
  assert.equal(canErase('secret', '  ERASE '), true)
  assert.equal(canErase('', 'ERASE'), false)
  assert.equal(canErase('secret', 'erase'), false)
  assert.equal(canErase('secret', ''), false)
  assert.equal(canErase(null, 'ERASE'), false)
})

test('the word in the screen is the word the server wants', () => {
  const server = path.join(here, '..', '..', 'backend', 'app', 'erase.py')
  if (!fs.existsSync(server)) return // src sent alone, without the backend folder
  assert.match(fs.readFileSync(server, 'utf8').replace(/\r/g, ''), /CONFIRM_WORD = "ERASE"/)
})

test('wiring: a card on the Backup page opens the dialog, it is never switched off by the read-only rule, and it offers the backup first', () => {
  const page = read('pages/BackupPage.jsx')
  assert.match(page, /<EraseDialog onBackupFirst=\{onDownload\}/)
  const btn = /setErasing\(true\)[^>]*>/.exec(page)[0]
  assert.doesNotMatch(btn, /\bro\b|lock\(\)/, 'erasing must work after a license has ended')
  const dlg = read('components/EraseDialog.jsx')
  assert.match(dlg, /type="password"/)
  assert.match(dlg, /disabled=\{!ok\}/)
  assert.match(dlg, /eraseAll\(password, word\.trim\(\)\)/)
  assert.match(read('lib/years.js'), /'\/api\/erase', 'POST'/)
})

test('every text of the erase screens has a Filipino line and keeps its placeholders', () => {
  for (const f of ['components/EraseDialog.jsx', 'pages/BackupPage.jsx']) {
    for (const m of read(f).matchAll(/\btr?\('((?:[^'\\]|\\.)*)'\)/g)) {
      const k = m[1].replace(/\\'/g, "'")
      if (/erase|Erase|backup first|password|Start again|cannot be undone|files could not|Removes every|It keeps/.test(k)) assert.ok(Object.hasOwn(FIL, k), `no Filipino for "${k}"`)
    }
  }
  assert.ok(FIL['Type {word} to confirm'].includes('{word}'))
  for (const k of ['The password is not right.', 'Type ERASE to confirm.']) assert.ok(Object.hasOwn(FIL, k), k)
})
