// Import an existing Excel class record (the DepEd e-class record: standard, GMRC / Values or Senior High, one sheet per term)
// into a Katuwang class record. Pure functions (the file is read by readXlsx first), so this runs in node tests too.
//   readRecordFile(arrayBuffer)  -> { sheets: [parsed term sheet], skipped: [sheet names that are not term sheets] }
//   matchLearners(rows, learners) -> one learner (or null) per row of the sheet
//   applySheet(rec, term, sheet, ids, opts) -> { rec, stats }
import { readXlsx } from './xlsx.js'
import { parseDepEdName } from './rosterFiles.js'
import * as E from './ecr.js'

const text = (v) => String(v ?? '').replace(/[\s ]+/g, ' ').trim()
const low = (v) => text(v).toLowerCase()
const plain = (v) => text(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const isInt = (v) => /^\d+$/.test(text(v))
const numOf = (v) => { const t = text(v).replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null }

// "FIRST TERM", "TERM 2", "Class record - third term"; a final grades sheet gives ''.
const WORD = { first: '1', '1st': '1', second: '2', '2nd': '2', third: '3', '3rd': '3' }
export function termOf(...labels) {
  for (const l of labels) {
    const s = low(l)
    if (!s || /final/.test(s)) continue
    const a = /\b(first|1st|second|2nd|third|3rd)\s+term\b/.exec(s)
    if (a) return WORD[a[1]]
    const b = /\bterm\s*([123])\b/.exec(s)
    if (b) return b[1]
  }
  return ''
}

// The cell to the right of a label ("GRADE LEVEL" ... "8"): the first non-empty cell that is not another label.
const LABELS = /^(region|division|school id|school name|school year|grade level|section|teacher|subject|cluster|units|\/ ?term|\/ ?year)$/
function valueAfter(rows, label, limit = 16) {
  for (let r = 0; r < Math.min(rows.length, limit); r++) {
    const row = rows[r] || []
    for (let c = 0; c < row.length; c++) {
      if (low(row[c]) !== label) continue
      for (let k = c + 1; k < row.length; k++) { const v = text(row[k]); if (v && !LABELS.test(low(v))) return v }
    }
  }
  return ''
}

// Reads one worksheet's rows. Returns null when it is not a class record term sheet.
export function parseTermSheet(name, rows) {
  const at = (r, c) => text(rows[r]?.[c])
  // the row with the exam columns (ST1 / ST 1, ST2, TE) is the header row
  let head = -1
  for (let r = 0; r < Math.min(rows.length, 40) && head < 0; r++) if ((rows[r] || []).some((v) => /^st ?1$/i.test(text(v)))) head = r
  if (head < 0) return null
  const row = rows[head]
  const width = row.length
  // the score columns of each group: a run of 1, 2, 3 ... ending at "Total"; the exams are ST1, ST2, TE
  const groups = []
  let run = []
  for (let c = 0; c < width; c++) {
    const v = text(row[c])
    if (isInt(v) && (run.length === 0 || Number(v) === run.length + 1)) run.push(c)
    else {
      if (run.length) groups.push({ cols: run, end: c }); run = []
      if (isInt(v) && Number(v) === 1) run = [c]
    }
  }
  if (run.length) groups.push({ cols: run, end: width })
  const exam = [/^st ?1$/i, /^st ?2$/i, /^te$/i].map((re) => row.findIndex((v) => re.test(text(v))))
  if (exam.some((c) => c < 0)) return null
  const gmrc = groups.length === 5
  if (groups.length !== 2 && !gmrc) return null
  const keys = gmrc ? ['wwc', 'wwa', 'ptc', 'pta', 'ptb'] : ['ww', 'pt']
  // the highest possible score row
  let hpsRow = -1
  for (let r = head + 1; r < Math.min(rows.length, head + 6); r++) if (/highest possible/i.test((rows[r] || []).map(text).join(' '))) { hpsRow = r; break }
  if (hpsRow < 0) return null
  // learners: the name column is the one that holds the MALE band
  let bandCol = -1
  for (let r = hpsRow + 1; r < Math.min(rows.length, hpsRow + 6) && bandCol < 0; r++) (rows[r] || []).forEach((v, c) => { if (bandCol < 0 && /^male$/i.test(text(v))) bandCol = c })
  if (bandCol < 0) return null
  // the numbers (1, 2, 3 ...) are in the band's column and the names in the next one (the names column of the DepEd files is C)
  const nameCol = rows.slice(hpsRow + 1).some((r) => text(r?.[bandCol + 1]) !== '' && numOf(r?.[bandCol + 1]) === null && !/^(fe)?male$/i.test(text(r?.[bandCol + 1]))) ? bandCol + 1 : bandCol
  const comps = []
  keys.forEach((key, g) => comps.push({ key, hps: groups[g].cols.map((c) => numOf(rows[hpsRow]?.[c])), cols: groups[g].cols }))
  comps.push({ key: 'ex', hps: exam.map((c) => numOf(rows[hpsRow]?.[c])), cols: exam })
  // weights: the "WS" cell after each group in the highest possible score row (0.2 or 20); split: "WS ST1", "WS ST2", "WS TE"
  const wsAfter = (from) => { const c = row.findIndex((v, i) => i > from && low(v) === 'ws'); return c < 0 ? null : numOf(rows[hpsRow]?.[c]) }
  const asPct = (v) => (v === null ? null : v <= 1 ? Math.round(v * 10000) / 100 : v)
  const weights = [...groups.map((g) => wsAfter(g.end - 1)), wsAfter(exam[2])].map(asPct)
  const splitCols = [/^ws st ?1$/i, /^ws st ?2$/i, /^ws te$/i].map((re) => row.findIndex((v) => re.test(text(v))))
  const split = splitCols.map((c) => (c < 0 ? null : numOf(rows[hpsRow]?.[c])))
  const goodW = weights.every((w) => w !== null) && !E.weightError(weights) ? weights : null
  const goodS = split.every((w) => w !== null) && !E.weightError(split) ? split : null
  // the learners
  const learners = []
  let sex = ''
  for (let r = hpsRow + 1; r < rows.length; r++) {
    const band = at(r, bandCol)
    if (/^male$/i.test(band)) { sex = 'M'; continue }
    if (/^female$/i.test(band)) { sex = 'F'; continue }
    const n = at(r, nameCol)
    if (!n || /^(learners'? names?|highest possible score|total|prepared by|checked by|noted by|approved by)/i.test(n) || numOf(n) !== null) continue
    const scores = {}
    for (const comp of comps) comp.cols.forEach((c, i) => { const v = text(rows[r]?.[c]); if (v !== '') scores[`${comp.key}${i}`] = v })
    learners.push({ row: r + 1, name: n, sex, scores })
  }
  const title = at(1, 1) || at(0, 1)
  const info = {
    grade: valueAfter(rows, 'grade level'), section: valueAfter(rows, 'section'), subject: valueAfter(rows, 'subject'),
    schoolYear: valueAfter(rows, 'school year'), teacher: valueAfter(rows, 'teacher'),
  }
  const term = termOf(name, title, ...rows.slice(0, 12).flat().map(text).filter((v) => /term/i.test(v)))
  return { name, term, info, layout: gmrc ? 'gmrc' : 'standard', comps, weights: goodW, split: goodS, learners }
}

// Reads the whole workbook. Sheets that are not term sheets (final grades, lookup tables) are listed in `skipped`.
export async function readRecordFile(input) {
  let book
  try { book = await readXlsx(input) } catch (e) {
    throw new Error(e.message === 'NOT_XLSX' ? 'This is not an Excel .xlsx file. Open it in Excel and use Save As .xlsx.' : 'Could not read that file.')
  }
  const sheets = []
  const skipped = []
  for (const s of book) {
    const parsed = parseTermSheet(s.name, s.rows)
    if (parsed) sheets.push(parsed); else skipped.push(s.name)
  }
  if (!sheets.length) throw new Error('No class record sheet was found in that file. Use a DepEd e-class record (TERM 1, TERM 2, TERM 3).')
  // two sheets claiming one term (or none): the term is left for the teacher to choose
  const seen = new Set()
  for (const s of sheets) { if (s.term && seen.has(s.term)) s.term = ''; seen.add(s.term) }
  return { sheets, skipped }
}

// Reads several files (for example the four files of one e-class download: Term 1, Term 2, Term 3, Final grades) as one.
// Files with no term sheet are listed in `skipped` instead of stopping the others; it only fails when no file has a term sheet.
//   inputs: [{ name, buffer }]  ->  { name, sheets (each with `from`: the file name), skipped, files: [names read] }
export async function readRecordFiles(inputs) {
  const sheets = []
  const skipped = []
  const files = []
  let firstError = ''
  for (const { name, buffer } of inputs) {
    try {
      const r = await readRecordFile(buffer)
      r.sheets.forEach((s) => sheets.push({ ...s, from: name }))
      r.skipped.forEach((n) => skipped.push(n))
      files.push(name)
    } catch (e) {
      if (!firstError) firstError = e.message
      skipped.push(name)
    }
  }
  if (!sheets.length) throw new Error(firstError || 'Could not read that file.')
  // one term claimed by two sheets of different files: leave the choice to the teacher
  const seen = new Set()
  for (const s of sheets) { if (s.term && seen.has(s.term)) s.term = ''; seen.add(s.term) }
  return { name: files.length === 1 ? files[0] : '', sheets, skipped, files }
}

// Two reads joined (the teacher adds more files to the ones already read).
export function joinRecordReads(a, b) {
  const sheets = [...a.sheets, ...b.sheets].map((s) => ({ ...s }))
  const seen = new Set()
  for (const s of sheets) { if (s.term && seen.has(s.term)) s.term = ''; seen.add(s.term) }
  const files = [...(a.files || (a.name ? [a.name] : [])), ...(b.files || [])]
  return { name: files.length === 1 ? files[0] : '', sheets, skipped: [...a.skipped, ...b.skipped], files }
}

// ---- matching learners ----
const words = (v) => plain(v).split(' ').filter(Boolean)
const keyOf = (p) => ({
  full: [plain(p.lastName), plain(p.firstName), plain(p.middleName)],
  last: plain(p.lastName), given: words(p.firstName), mid: words(p.middleName),
  tokens: words(`${p.lastName} ${p.firstName} ${p.middleName}`).sort().join(' '),
})
// "Cruz, Juan D." (a middle initial, written after the first name) is the same learner as Cruz, Juan Dela.
const loose = (f, l) => {
  if (!f.last || f.last !== l.last || !l.given.length) return false
  const all = [...f.given, ...f.mid]
  if (!l.given.every((w, i) => all[i] === w)) return false
  const rest = all.slice(l.given.length)
  return rest.every((w, i) => l.mid[i] && l.mid[i][0] === w[0])
}
// One learner (or null) for each file row. Exact name first, then last + first name, then a middle initial, then the same words
// in any order. A learner is used once; a name that fits two learners equally is left unmatched, so a score never lands on the wrong child.
export function matchLearners(fileRows, learners) {
  const out = new Array(fileRows.length).fill(null)
  const taken = new Set()
  const L = learners.map((l) => ({ l, k: keyOf(l) }))
  const F = fileRows.map((r) => keyOf(parseDepEdName(r.name)))
  const pass = (same) => {
    F.forEach((fk, i) => {
      if (out[i]) return
      const hits = L.filter((x) => !taken.has(x.l.id) && same(fk, x.k))
      if (hits.length !== 1) return
      const rivals = F.filter((o, j) => !out[j] && same(o, hits[0].k)).length
      if (rivals === 1) { out[i] = hits[0].l; taken.add(hits[0].l.id) }
    })
  }
  pass((a, b) => a.full.join('|') === b.full.join('|'))
  pass((a, b) => a.last === b.last && a.given.join(' ') === b.given.join(' '))
  pass(loose)
  pass((a, b) => a.tokens && a.tokens === b.tokens)
  return out
}

// ---- applying a sheet to a record ----
const emptyCol = () => ({ hps: '', title: '', testId: '' })
const sameList = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.001)

// The preset (or custom weights) that fits the weights of the file.
export function presetFor(rec, sheet, grade) {
  if (sheet.layout === 'gmrc') return { preset: 'gmrc', weights: null }
  if (!sheet.weights) return null
  const hit = E.presetsFor(grade).find((p) => E.layoutOf(p.id) === 'standard' && sameList(p.weights, sheet.weights) && (!sheet.split || sameList(p.split, sheet.split)))
  return hit ? { preset: hit.id, weights: hit.weights } : { preset: 'custom', weights: sheet.weights, split: sheet.split || rec.split }
}

// Puts the sheet in `term` of the record: its columns (highest possible scores) and the scores of the matched learners.
// ids: learner id for each row of the sheet (null = not in this class). opts.weights: also take the weights of the file.
export function applySheet(rec, term, sheet, ids, { weights = false, grade = '' } = {}) {
  const stats = { learners: 0, scores: 0, notNumber: 0, tooHigh: 0, noColumn: 0, columns: 0, unmatched: 0, replaced: 0 }
  let out = rec
  if (weights) {
    const p = presetFor(rec, sheet, grade)
    if (p) out = E.cleanRecord({ ...out, preset: p.preset, ...(p.weights ? { weights: p.weights, split: p.split || out.split } : {}) }, { classId: rec.classId, subject: rec.subject, grade })
  } else if (sheet.layout === 'gmrc' && E.layoutOf(out.preset) !== 'gmrc') out = E.cleanRecord({ ...out, preset: 'gmrc' }, { classId: rec.classId, subject: rec.subject, grade })
  // the layout of the file must be the layout of the record (a GMRC sheet cannot go into a standard record)
  if (sheet.layout !== E.layoutOf(out.preset)) return { rec, stats, error: 'This sheet is a different kind of record than the subject (for example GMRC / Values). Change the subject setup first.' }
  const before = out.terms[term]
  stats.replaced = Object.values(before.scores).reduce((n, s) => n + Object.keys(s).length, 0)
  const cols = {}
  for (const comp of E.compsOf(out)) {
    const file = sheet.comps.find((c) => c.key === comp.key)
    const have = before.cols[comp.key] || []
    const n = Math.max(have.length, file ? file.cols.length : 0)
    cols[comp.key] = Array.from({ length: n }, (_, i) => {
      const h = file?.hps[i]
      return h > 0 ? { ...emptyCol(), hps: h } : emptyCol()
    })
    stats.columns += cols[comp.key].filter((c) => c.hps).length
  }
  const scores = {}
  sheet.learners.forEach((row, i) => {
    const id = ids[i]
    if (!id) { stats.unmatched++; return }
    stats.learners++
    for (const [key, raw] of Object.entries(row.scores)) {
      const m = /^([a-z]+)(\d+)$/.exec(key)
      const col = cols[m[1]]?.[Number(m[2])]
      const v = numOf(raw)
      if (!col || !(col.hps > 0)) { stats.noColumn++; continue }
      if (v === null) { stats.notNumber++; continue }
      if (v > col.hps) { stats.tooHigh++; continue }
      ;(scores[id] ||= {})[key] = Math.round(v * 100) / 100
      stats.scores++
    }
  })
  const termsUsed = E.ECR_TERMS.filter((t) => t === term || out.termsUsed.includes(t))
  return { rec: { ...out, termsUsed, terms: { ...out.terms, [term]: { cols, scores } } }, stats }
}
