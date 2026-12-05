// Scores (s17): what is saved for each checked answer sheet, and the rules around saving.
// One record per learner per test (id = sc_<test>_<learner>). A test with two or more pages keeps one entry per page in
// `pages`, and `score` is their sum. `answers` keeps what was read for every item ({ a: 'B', st: 'ok', ok: true }), so the
// score can be worked out again later when the key changes (s20) and item analysis can use it (s22).
import { itemList } from './tests.js'

export const scoreId = (testId, learnerId) => `sc_${testId}_${learnerId}`

const BENIGN = /turned upright/i // a turned photo is not a problem
export const sheetNeedsLook = (read, scanFlags = []) =>
  !!read && (read.doubles > 0 || read.light > 0 || read.match < 0.6 || [...read.flags, ...scanFlags.filter((f) => !BENIGN.test(f))].length > 0)

// Why a read sheet cannot be saved yet, in plain words ('' = it can).
export function saveBlocker({ read, test, learnerId, isKey }) {
  if (isKey) return 'This is a key sheet, not a learner paper.'
  if (!test) return 'Choose the test first.'
  if (!read) return 'This sheet has not been read.'
  if (read.match < 0.6) return 'The bubbles do not line up with this test. Check the test and the paper size.'
  if (!learnerId) return 'Choose whose paper this is.'
  return ''
}

// The saved record after adding one page. `previous` is the record already saved for this learner and test (or null).
export function makeScore({ test, learner, set = '', page = 1, read, file = '', scanFlags = [], previous = null, now = new Date().toISOString() }) {
  const answers = { ...(previous?.answers || {}) }
  for (const r of read.rows) answers[r.n] = { a: r.status === 'double' ? r.marks.join('') : r.answer || '', st: r.status, ok: r.correct, ...(r.fixed ? { fx: true } : {}) }
  const pages = { ...(previous?.pages || {}) }
  pages[page] = { score: read.haveKey ? read.score : null, total: read.total, file, at: now, look: sheetNeedsLook(read, scanFlags) }
  const list = Object.values(pages)
  const keyed = list.every((p) => p.score !== null)
  const score = keyed ? Math.round(list.reduce((n, p) => n + p.score, 0) * 100) / 100 : null
  const total = Math.round(list.reduce((n, p) => n + (p.total || 0), 0) * 100) / 100
  return {
    id: scoreId(test.id, learner.id), testId: test.id, learnerId: learner.id, classId: learner.classId || test.classId,
    schoolYear: test.schoolYear, set: set || previous?.set || '', score, total, pages, answers,
    complete: Object.keys(answers).length >= itemList(test).length,
    status: list.some((p) => p.look) ? 'check' : 'ok', updated: now,
  }
}

// Which sheets of a batch can go in without asking. `entries`: { id, learnerId, page, file } in list order; `saved`: records of
// this test. Gives id -> { state: 'new' | 'listed' | 'saved', other } where 'listed' = another sheet of this list is the same
// learner and page (the first one is 'new'), 'saved' = a different file is already saved for that page.
export function planSave(entries, saved) {
  const byLearner = new Map(saved.map((s) => [s.learnerId, s]))
  const firstOf = new Map(), out = {}
  for (const e of entries) {
    if (!e.learnerId) { out[e.id] = { state: 'new' }; continue }
    const k = `${e.learnerId}|${e.page}`
    const old = byLearner.get(e.learnerId)?.pages?.[e.page]
    if (firstOf.has(k)) out[e.id] = { state: 'listed', other: firstOf.get(k).file }
    else {
      firstOf.set(k, e)
      out[e.id] = old && old.file !== e.file ? { state: 'saved', other: old.file } : { state: 'new' }
    }
  }
  return out
}

// Learners of the class with no score saved for this test yet.
export const missingLearners = (learners, saved) => {
  const have = new Set(saved.map((s) => s.learnerId))
  return learners.filter((l) => !have.has(l.id))
}
