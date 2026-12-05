// s20: work out saved scores again when the answer key changes (or was added after the sheets were checked).
// A saved record keeps what was read for every item (`answers[n] = { a, st, ok, fx? }`), so no photo is needed.
// Same rules as scoreItems(): void is not counted, bonus always earns the points, blank and double earn 0,
// a clear or faint single mark is right when it equals the key.
import { keyForSet, itemList } from './tests.js'

const round = (x) => Math.round(x * 100) / 100

// `pageOf(n)` gives the page of the sheet that item n is printed on (1 for a one-page test).
// Returns { score, total, pages: { [page]: { score, total } }, haveKey }.
export function rescoreAnswers(test, rec, pageOf = () => 1) {
  const { key, special } = keyForSet(test, rec.set || 'A')
  const haveKey = key.some((k) => k)
  const have = new Set(Object.keys(rec.pages || {}).map(Number))
  const pages = {}
  for (const it of itemList(test)) {
    const pg = pageOf(it.n)
    if (!have.has(pg)) continue
    const p = (pages[pg] ||= { score: 0, total: 0 })
    const sp = special[it.n] || '', want = key[it.n - 1] || '', pts = Number(it.part.points) || 0
    if (sp === 'void') continue
    p.total += pts
    const a = rec.answers?.[it.n]
    if (sp === 'bonus') p.score += pts
    else if (want && a && (a.st === 'ok' || a.st === 'light') && a.a === want) p.score += pts
  }
  let score = 0, total = 0
  for (const p of Object.values(pages)) { p.score = round(p.score); p.total = round(p.total); score += p.score; total += p.total }
  return { haveKey, score: haveKey ? round(score) : null, total: round(total), pages }
}

// The record with its score worked out again, or null when nothing changes.
export function rescoreRecord(test, rec, pageOf) {
  if (rec.manual) return null // a typed score or an absent mark (s21) has no answers to work from
  const r = rescoreAnswers(test, rec, pageOf)
  const pages = { ...rec.pages }
  for (const [pg, p] of Object.entries(r.pages)) pages[pg] = { ...pages[pg], score: r.haveKey ? p.score : null, total: p.total }
  const next = { ...rec, score: r.score, total: r.total, pages, updated: new Date().toISOString() }
  const same = next.score === rec.score && next.total === rec.total && Object.keys(pages).every((k) => pages[k].score === rec.pages[k]?.score && pages[k].total === rec.pages[k]?.total)
  return same ? null : next
}
