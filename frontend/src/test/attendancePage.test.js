// ecrprev S3: the Attendance page is wired into the menu and every text on it has a Filipino line.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PAGES, WORKSPACE, headOf } from '../nav.js'
import { FIL } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('Attendance sits in the Workspace beside the class record and opens its page', () => {
  assert.deepEqual(WORKSPACE, ['school', 'class', 'report-record', 'attendance'])
  assert.equal(PAGES.attendance.icon, 'calendar')
  assert.equal(headOf('attendance').title, 'Attendance record')
  const app = rd('App.jsx')
  assert.match(app, /lazy\(\(\) => import\('\.\/pages\/AttendancePage\.jsx'\)\)/)
  assert.match(app, /page === 'attendance'\) view = <AttendancePage/)
})

test('every text passed to tr() or fmt() on the Attendance page has a Filipino line', () => {
  const src = rd('pages/AttendancePage.jsx')
  const texts = new Set()
  for (const m of src.matchAll(/\b(?:tr|fmt)\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) texts.add(m[2].replace(/\\'/g, "'"))
  for (const m of src.matchAll(/\[\s*'([^']+)',\s*'(?:enrolled|absent|late|ada|pct|five)'/g)) texts.add(m[1]) // the summary labels
  for (const m of src.matchAll(/'(Saved on this device|Could not [^']+|Add a class[^']+)'/g)) texts.add(m[1])
  assert.ok(texts.size > 15)
  assert.deepEqual([...texts].filter((t) => FIL[t] === undefined), [])
})

test('the page does not use browser dialogs and does not save from a loop', () => {
  const src = rd('pages/AttendancePage.jsx')
  assert.ok(!/\b(alert|confirm|prompt)\(/.test(src))
  assert.ok(!/forEach\([^)]*saveMark|for \([^)]*\)\s*\{[^}]*saveMark/.test(src))
})
