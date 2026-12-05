// lively H1: the rules behind the "Today" card on Home (pure: no React, no database). The card only READS what the app already keeps.
// Each item is one button to the screen where the work is done: { id, page, text, vars, n }. `text` is the English key (translated with t()),
// `vars` fill its {placeholders}, `n` is the count shown in the badge (0 = no badge).
// Not here on purpose: a quarter or "quarter ending soon". The school calendar is not data this app keeps (each test has its own term),
// so guessing dates would be wrong for some schools. It can come back when the school's quarter dates are a setting.
import { keyStatus, sortTests, testName } from './tests.js'

export const BACKUP_STALE_DAYS = 14
export const MAX_TEST_ITEMS = 3

// Whole days since the backup (0 = today), or null when the text is not a date.
export const backupAge = (iso, now = new Date()) => {
  const d = new Date(iso)
  if (!iso || Number.isNaN(d.getTime())) return null
  return Math.max(0, Math.floor((now - d) / 86400000))
}

export const fill = (text, vars = {}) => Object.entries(vars).reduce((a, [k, v]) => a.split(`{${k}}`).join(String(v)), text)

// learners, tests, scores = every record of the current school year; backup = the "last backup" ISO text ('' = none).
export function todayItems({ learners = [], tests = [], scores = [], backup = '', now = new Date() } = {}) {
  const items = []
  const hasData = learners.length + tests.length + scores.length > 0

  // 1. papers the reader flagged: they wait for a look
  const look = scores.filter((s) => s.status === 'check').length
  if (look) items.push({ id: 'look', page: 'check', text: 'Sheets that need your check', vars: {}, n: look })

  // 2. tests that already have papers but no finished answer key
  const byTest = new Map()
  for (const s of scores) byTest.set(s.testId, (byTest.get(s.testId) || 0) + 1)
  const noKey = tests.filter((t) => { const k = keyStatus(t); return byTest.has(t.id) && k.needed > 0 && k.set < k.needed })
  if (noKey.length) items.push({ id: 'nokey', page: 'test', text: 'Tests with papers but an unfinished answer key', vars: {}, n: noKey.length })

  // 3. tests being checked where some learners have no paper yet (a test not started is not nagged about)
  const finished = sortTests(tests).filter((t) => { const k = keyStatus(t); return byTest.has(t.id) && k.needed > 0 && k.set === k.needed })
  let shown = 0
  for (const t of finished) {
    if (shown >= MAX_TEST_ITEMS) break
    const have = new Set(scores.filter((s) => s.testId === t.id).map((s) => s.learnerId))
    const missing = learners.filter((l) => l.classId === t.classId && !have.has(l.id)).length
    if (missing) { items.push({ id: `left-${t.id}`, page: 'check', text: 'Papers still to check in {test}', vars: { test: testName(t) }, n: missing }); shown++ }
  }

  // 4. learners without an LRN
  const noLrn = learners.filter((l) => !l.lrn).length
  if (noLrn) items.push({ id: 'lrn', page: 'class', text: 'Learners without an LRN', vars: {}, n: noLrn })

  // 5. backup: none yet (only once there is something to lose) or older than 14 days
  if (hasData) {
    const age = backupAge(backup, now)
    if (age === null) items.push({ id: 'backup', page: 'db-backup', text: 'No backup yet', vars: {}, n: 0 })
    else if (age >= BACKUP_STALE_DAYS) items.push({ id: 'backup', page: 'db-backup', text: 'Your last backup is {days} days old', vars: { days: age }, n: 0 })
  }
  return { hasData, items }
}
