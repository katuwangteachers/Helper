// builder S1: the Test Result "Builder". The teacher types, by hand, how many learners got each score (Freq.) and how many got each item right (Correct),
// for IP and Non-IP learners, and the table of Test Results > Correct responses is worked out from it. Pure (no React).
// Same rules as trSheet.js: Score x Freq = score x frequency; % Mastery = Correct / cases; the total of Score x Freq must equal the total of Correct.
import { interpretation, masteryLevels, scoreBands, TR_BANDS } from './trSheet.js'
import { competencyAnalysis } from './trCompetency.js'
import { cleanCompetencies, emptyPart } from './tests.js'

export const BUILD_MAX = 100 // highest possible score the Builder takes (the same limit as the items of a test)
export const BUILD_GROUPS = ['all', 'ip', 'non']
const r2 = (x) => Math.round(x * 100) / 100

// A typed count: a whole number from 0 to 9999, or '' for an empty cell.
export function cleanCount(v) {
  const s = String(v ?? '').replace(/[^0-9]/g, '').slice(0, 4)
  return s === '' ? '' : Number(s)
}
export const cleanHp = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(1, Math.min(BUILD_MAX, n)) : 0 }

export const emptyGroup = () => ({ freq: {}, correct: {}, marks: {} })
export const emptyBuild = (hp = 50) => ({ id: '', name: '', classId: '', subject: '', term: '', hp: cleanHp(hp) || 50, ip: emptyGroup(), non: emptyGroup(), competencies: [], source: null })

const cleanMap = (m, lo, hp) => {
  const out = {}
  for (const [k, v] of Object.entries(m || {})) { const n = Number(k), c = cleanCount(v); if (Number.isInteger(n) && n >= lo && n <= hp && c !== '') out[n] = c }
  return out
}
const LEVEL_IDS = ['NOT MASTERED', 'NEARLY MASTERED', 'MASTERED']
const cleanMarks = (m, hp) => { const out = {}; for (const [k, v] of Object.entries(m || {})) { const n = Number(k); if (Number.isInteger(n) && n >= 1 && n <= hp && LEVEL_IDS.includes(v)) out[n] = v } return out }
// where an imported Freq. came from: { subject, term, key } of the class record, or null when the Freq. was typed or filled
const cleanSource = (s) => (s && s.key ? { subject: String(s.subject || '').slice(0, 80), term: String(s.term || ''), key: String(s.key).slice(0, 8) } : null)
export function cleanBuild(b) {
  const hp = cleanHp(b?.hp) || 50
  const g = (x) => ({ freq: cleanMap(x?.freq, 0, hp), correct: cleanMap(x?.correct, 1, hp), marks: cleanMarks(x?.marks, hp) })
  return { id: String(b?.id || ''), classId: String(b?.classId || ''), subject: String(b?.subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), term: ['1', '2', '3'].includes(String(b?.term)) ? String(b.term) : '', name: String(b?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), hp, ip: g(b?.ip), non: g(b?.non), competencies: cleanCompetencies(b?.competencies), source: cleanSource(b?.source) }
}

// The server keeps up to 10,000 characters per setting, so a saved build holds each level as 0, 1 or 2 instead of its words.
const mapMarks = (b, fn) => {
  const g = (x) => ({ ...x, marks: Object.fromEntries(Object.entries(x?.marks || {}).map(([k, v]) => [k, fn(v)])) })
  return { ...b, ip: g(b?.ip), non: g(b?.non) }
}
export const packBuild = (b) => mapMarks(b, (v) => LEVEL_IDS.indexOf(v))
export const unpackBuild = (b) => mapMarks(b, (v) => LEVEL_IDS[v] ?? v)

// The competencies read the items as the items of one test with `hp` one-point items.
export const competencyTest = (hp, competencies) => ({ parts: [{ ...emptyPart('mc'), id: 'builder', count: hp }], competencies })
// Same figures as Competencies analysis of a Test Result, from the Correct column of the table.
export function builderCompetencies(sheet, competencies) {
  const correct = Object.fromEntries(sheet.ladder.filter((r) => r.score >= 1 && r.e !== null).map((r) => [r.score, r.e]))
  return competencyAnalysis({ test: competencyTest(sheet.hp, competencies), correct, cases: sheet.cases, mps: sheet.stats.mps, bands: sheet.bands })
}

// The two groups added together: this is what "All learners" shows.
export function sumGroups(a, b, hp) {
  const add = (x, y, lo) => { const o = {}; for (let s = lo; s <= hp; s++) { const v = (Number(x?.[s]) || 0) + (Number(y?.[s]) || 0); const typed = x?.[s] !== undefined || y?.[s] !== undefined; if (typed) o[s] = v } return o }
  return { freq: add(a.freq, b.freq, 0), correct: add(a.correct, b.correct, 1) }
}

// group = { freq, correct } -> everything the table and the tiles show.
export function builderSheet(hp, group) {
  const freq = group?.freq || {}, correct = group?.correct || {}
  let cases = 0
  for (let s = 0; s <= hp; s++) cases += Number(freq[s]) || 0
  const typedE = Object.keys(correct).some((k) => Number(k) >= 1 && Number(k) <= hp)
  const ladder = []
  for (let s = hp; s >= 0; s--) {
    const f = Number(freq[s]) || 0
    const e = s >= 1 && correct[s] !== undefined && correct[s] !== '' ? Number(correct[s]) : null
    const pct = e !== null && cases > 0 ? r2((e / cases) * 100) : null
    ladder.push({ score: s, f, d: f * s, e, pct, text: interpretation(pct) })
  }
  const totalD = ladder.reduce((n, r) => n + r.d, 0)
  const totalE = typedE ? ladder.reduce((n, r) => n + (r.e || 0), 0) : null
  const balanced = totalE === null || cases === 0 ? null : totalD === totalE
  const exact = cases ? totalD / cases : null // MPS and the rest use the unrounded mean, as the spreadsheet does
  const mean = exact === null ? null : r2(exact)
  const mps = exact === null ? null : r2((exact / hp) * 100)
  const scores = ladder.filter((r) => r.f > 0).map((r) => r.score)
  // the Computation figures of the TR sheet, by the same rules as trSheet.js ("Standard Deviation" there is the square root of the mean)
  const sqrtMean = exact === null ? null : r2(Math.sqrt(exact))
  const aboveMean = cases ? r2((ladder.reduce((n, r) => (r.score > exact ? n + r.f : n), 0) / cases) * 100) : null
  const tabulatedMean = exact === null ? null : r2((exact / hp) * 50 + 50)
  const over = ladder.filter((r) => r.e !== null && r.e > cases).map((r) => r.score)
  return {
    hp, cases, ladder, totals: { f: cases, d: totalD, e: totalE }, balanced, over,
    stats: { highestPossible: hp, highest: scores.length ? Math.max(...scores) : null, lowest: scores.length ? Math.min(...scores) : null, cases, totalCorrect: totalD, mean, sqrtMean, mps, aboveMean, tabulatedMean,
      level: mps === null ? '' : (TR_BANDS.find((b) => mps >= b.lowPct) || TR_BANDS.at(-1)).label },
    bands: scoreBands(hp, freq, cases), levels: masteryLevels(hp, freq, cases),
  }
}

// Plain-words things to look at, for the note under the table.
export function builderNotes(sheet) {
  const notes = []
  if (sheet.over.length) notes.push('A Correct number is bigger than the number of learners. Check the items marked in red.')
  if (sheet.balanced === false) notes.push('Total Score (Frequency) is not equal to Total No. of Correct Response. Check the numbers you typed.')
  return notes
}

// The group a table shows: 'all' adds IP and Non-IP, the others are typed.
export const groupOf = (b, which) => (which === 'ip' ? b.ip : which === 'non' ? b.non : sumGroups(b.ip, b.non, b.hp))
export const newBuildId = (now = Date.now()) => `bld_${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`

// ---- limits from the class (builder S2): the class list says how many IP and Non-IP learners there are, so a group can never hold more.
// counts = { ip, non } of the chosen class, or null when no class is chosen (no limit).
export const limitOf = (counts, which) => (!counts ? null : which === 'ip' ? counts.ip : which === 'non' ? counts.non : counts.ip + counts.non)
export function freqUsed(group, hp, except = -1) {
  let n = 0
  for (let s = 0; s <= hp; s++) if (s !== except) n += Number(group?.freq?.[s]) || 0
  return n
}
// A typed Freq. may only use what is left of the group (the other rows are already counted); a typed Correct may not pass the group size.
export function capTyped(field, c, group, hp, score, limit) {
  if (c === '' || limit === null || limit === undefined) return { value: c, capped: false }
  const room = Math.max(0, field === 'freq' ? limit - freqUsed(group, hp, score) : limit)
  return c > room ? { value: room, capped: true, room } : { value: c, capped: false }
}

// builder S9: a build made before it had a Subject: the words of its name that are not the grade, the section, the term or the word "Examination" ("Mathematics Lawaan" -> "Mathematics").
const NAME_NOISE = new Set(['grade', 'term', 'quarter', 'examination', 'exam', 'test', 'periodical', 'summative', 'result', 'results', 'first', 'second', 'third', 'fourth', '1st', '2nd', '3rd', '4th', 'sy', 'year'])
export function guessSubject(name, cls = null) {
  const sec = new Set(String(cls?.section || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
  const words = String(name || '').split(/\s+/).filter((w) => {
    const k = w.toLowerCase().replace(/[^a-z0-9]/g, '')
    return k && !NAME_NOISE.has(k) && !sec.has(k) && !/^\d+$/.test(k) && !/^\d{4}\d{4}$/.test(k)
  })
  return words.join(' ').slice(0, 60)
}
