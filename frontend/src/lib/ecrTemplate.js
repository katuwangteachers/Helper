// s32: the class record as the set DepEd Excel templates (src/templates/*.xlsx), filled in with the saved data.
// One template per kind of subject: ECR (standard), gmrcECR (GMRC / Values), sshsECR (Senior High) and the matching
// final-grades file (FINAL, sshsFINAL). Each file is the template itself (logos, merges, formulas, print setup kept);
// only the cells below are changed. Pure functions: the template bytes are passed in, so this runs in node tests too.
import { openZip, writeZip } from './zip.js'
import { colName } from './ecrXlsx.js'
import { compsOf, isShsGrade, EXAM_NAMES } from './ecr.js'
import { compCols } from './ecrSheet.js'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const colIndex = (name) => [...name].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
const cols = (from, n) => Array.from({ length: n }, (_, i) => colName(colIndex(from) + i))

// Which template a record uses.
export function templateFor(rec, grade) {
  if (isShsGrade(grade)) return { term: 'sshsECR', final: 'sshsFINAL' }
  return { term: rec.preset === 'gmrc' ? 'gmrcECR' : 'ECR', final: 'FINAL' }
}

// ---- where things sit in each template (row numbers are 1-based, as in Excel) ----
const LAYOUT = {
  ECR: {
    head: { region: 'F5', division: 'R5', schoolId: 'Z5', school: 'F7', year: 'Z7', grade: 'J10', section: 'J11', teacher: 'Q10', subject: 'AA10' },
    term: 'B10', title: 'B2', male: 18, female: 69, cap: 50, name: 'C', hps: 15, weightRow: 15, split: ['W', 'X', 'Y'], hpsTotal: false,
    comps: [
      { key: 'ww', input: cols('F', 5), calc: ['K', 'L', 'M'] },
      { key: 'pt', input: cols('N', 3), calc: ['Q', 'R', 'S'] },
      { key: 'ex', input: ['T', 'U', 'V'], calc: ['Z', 'AA'], each: ['W', 'X', 'Y'] },
    ],
    out: { initial: 'AB', grade: 'AC', descriptor: 'AD' },
  },
  gmrcECR: {
    head: { region: 'F5', division: 'S5', schoolId: 'AI5', school: 'F7', year: 'AI7', grade: 'L10', section: 'L11', teacher: 'AB10', subject: 'AR10' },
    term: 'B10', title: null, male: 19, female: 70, cap: 50, name: 'C', hps: 16, weightRow: 16, split: ['AQ', 'AR', 'AS'], hpsTotal: true,
    comps: [
      { key: 'wwc', input: cols('F', 5), calc: ['K', 'L', 'M'] },
      { key: 'wwa', input: cols('N', 5), calc: ['S', 'T', 'U'] },
      { key: 'ptc', input: cols('V', 3), calc: ['Y', 'Z', 'AA'] },
      { key: 'pta', input: cols('AB', 3), calc: ['AE', 'AF', 'AG'] },
      { key: 'ptb', input: cols('AH', 3), calc: ['AK', 'AL', 'AM'] },
      { key: 'ex', input: ['AN', 'AO', 'AP'], calc: ['AT', 'AU'], each: ['AQ', 'AR', 'AS'] },
    ],
    out: { initial: 'AV', grade: 'AW', descriptor: 'AX' },
  },
  sshsECR: {
    head: { region: 'H6', division: 'P6', schoolId: 'AA6', school: 'H7', year: 'AA7', grade: 'H9', section: 'N9', subject: 'U9', teacher: 'H10' },
    term: 'B9', title: null, male: 17, female: 68, cap: 50, name: 'C', hps: 14, weightRow: 12, weightCells: ['D', 'Q', 'AD'], weightLink: ['P', 'AC', 'AK'], split: ['AG', 'AH', 'AI'], splitRow: 14, hpsTotal: true,
    comps: [
      { key: 'ww', input: cols('D', 10), calc: ['N', 'O', 'P'] },
      { key: 'pt', input: cols('Q', 10), calc: ['AA', 'AB', 'AC'] },
      { key: 'ex', input: ['AD', 'AE', 'AF'], calc: ['AJ', 'AK'], each: ['AG', 'AH', 'AI'] },
    ],
    out: { initial: 'AL', grade: 'AM', descriptor: null },
  },
  FINAL: {
    head: { region: 'D5', division: 'G5', schoolId: 'J5', school: 'D6', year: 'J6', grade: 'D9', section: 'D10', teacher: 'I10', subject: 'I9' },
    male: 14, female: 65, cap: 50, name: 'C', terms: ['F', 'G', 'H'], grade: 'I', descriptor: 'J', remarks: 'K', title: null, sheet: 'FINAL GRADES',
  },
  sshsFINAL: {
    head: { region: 'E5', division: 'G5', schoolId: 'I5', school: 'E6', year: 'I6', grade: 'D9', section: 'D10', teacher: 'D12', subject: 'G9' },
    male: 17, female: 68, cap: 50, name: 'C', terms: ['E', 'F', 'G'], grade: 'H', descriptor: 'I', remarks: null, title: null, sheet: 'FINAL GRADES',
    units: { terms: 'F13', per: 'I13', total: 'J13' },
  },
}

// ---- editing the sheet XML ----
// edits: Map ref -> number | string | null (blank) | { v, f } (v = shown value; f = formula text to write, without "=").
export function patchSheet(xml, edits) {
  const byRow = new Map()
  for (const [ref, val] of edits) {
    const row = Number(ref.match(/\d+/)[0])
    if (!byRow.has(row)) byRow.set(row, [])
    byRow.get(row).push([ref, val])
  }
  let out = xml
  for (const [row, list] of byRow) {
    const rowRe = new RegExp(`<row r="${row}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`)
    const m = out.match(rowRe)
    if (!m) throw new Error(`TEMPLATE_ROW ${row}`)
    let rowXml = m[0]
    for (const [ref, val] of list) rowXml = patchCell(rowXml, ref, val)
    out = out.slice(0, m.index) + rowXml + out.slice(m.index + m[0].length)
  }
  return out
}

function cellXml(ref, attrs, inner, val) {
  const s = (attrs.match(/ s="\d+"/) || [''])[0]
  const old = inner || ''
  let f = (old.match(/<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/) || [''])[0]
  let v = val
  if (val && typeof val === 'object') {
    if (val.f !== undefined) f = `<f>${esc(val.f)}</f>`
    if (val.drop) f = ''
    v = val.v
  }
  if (v === null || v === undefined || v === '') return f ? `<c r="${ref}"${s} t="str">${f}<v></v></c>` : `<c r="${ref}"${s}/>`
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}>${f}<v>${Math.round(v * 1e6) / 1e6}</v></c>`
  if (f) return `<c r="${ref}"${s} t="str">${f}<v>${esc(v)}</v></c>`
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
}

function patchCell(rowXml, ref, val) {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`)
  const m = rowXml.match(re)
  if (m) return rowXml.slice(0, m.index) + cellXml(ref, m[1], m[2], val) + rowXml.slice(m.index + m[0].length)
  // The cell is not in the template row: add it in column order.
  const want = colIndex(ref.replace(/\d+/g, ''))
  const fresh = cellXml(ref, '', '', val)
  const cellRe = /<c r="([A-Z]+)\d+"/g
  let hit
  while ((hit = cellRe.exec(rowXml))) if (colIndex(hit[1]) > want) return rowXml.slice(0, hit.index) + fresh + rowXml.slice(hit.index)
  return rowXml.replace(/<\/row>$/, `${fresh}</row>`)
}

// Everything a filled file needs to open cleanly: recalculated on opening, no stale calc chain or external link, view at the top.
export async function repack(bytes, sheetXml, { sheetName, oldName, sheets }) {
  const zip = openZip(bytes)
  const files = {}
  for (const name of zip.names) {
    if (name === 'xl/calcChain.xml' || name.startsWith('xl/externalLinks/') || name.endsWith('/')) continue
    files[name] = await zip.bytes(name)
  }
  const dec = new TextDecoder()
  const text = (n) => dec.decode(files[n])
  let wb = text('xl/workbook.xml')
  wb = wb.replace(/<calcPr[^>]*\/>/, '<calcPr calcId="191029" fullCalcOnLoad="1"/>')
    .replace(/<externalReferences>[\s\S]*?<\/externalReferences>/, '')
    .replace(/<definedName [^>]*>[^<]*\[1\][^<]*<\/definedName>/g, '')
  if (sheetName && sheetName !== oldName) {
    const q = `'${sheetName.replace(/'/g, "''")}'!`
    wb = wb.replace(`<sheet name="${oldName}"`, `<sheet name="${esc(sheetName)}"`)
      .split(`'${oldName}'!`).join(q).split(`${oldName}!`).join(q)
  }
  files['xl/workbook.xml'] = wb
  files['xl/_rels/workbook.xml.rels'] = text('xl/_rels/workbook.xml.rels').replace(/<Relationship [^>]*(?:calcChain|externalLink)[^>]*\/>/g, '')
  files['[Content_Types].xml'] = text('[Content_Types].xml').replace(/<Override [^>]*(?:calcChain|externalLink)[^>]*\/>/g, '')
  const tidy = (x) => x.replace(/ topLeftCell="[^"]*"/, '').replace(/<selection [^>]*\/>/, '<selection activeCell="A1" sqref="A1"/>')
  if (sheets) for (const [path, x] of Object.entries(sheets)) files[path] = tidy(x)
  else files['xl/worksheets/sheet1.xml'] = tidy(sheetXml)
  return writeZip(files)
}

const sheetNameOf = async (bytes) => /<sheet name="([^"]*)"/.exec(await openZip(bytes).text('xl/workbook.xml'))[1].replace(/&amp;/g, '&')

// "FIRST TERM" etc., in the case of the template.
const TERM_WORDS = { 1: 'FIRST', 2: 'SECOND', 3: 'THIRD' }
const fixed = (v) => (v === null || v === undefined || v === '' ? null : v)

// The sheet already says REGION, so "Region IV-A (CALABARZON)" is written as "IV-A".
export const regionCell = (v) => String(v ?? '').replace(/\s*\([^)]*\)\s*$/, '').replace(/^\s*region\s+/i, '').trim()

function headEdits(L, info) {
  const e = new Map()
  const h = L.head
  const put = (k, v) => { if (h[k]) e.set(h[k], v ?? '') }
  put('region', regionCell(info.region)); put('division', info.division); put('schoolId', info.schoolId); put('school', info.school)
  put('year', info.year); put('grade', info.grade); put('section', info.section); put('teacher', info.teacher); put('subject', info.subject)
  return e
}

// Learners by sex into the template's two lists; null when they do not fit (the plain writer is used instead).
export function seatLearners(rows, L) {
  const males = rows.filter((r) => r.learner.sex === 'M')
  const females = rows.filter((r) => r.learner.sex === 'F')
  if (males.length + females.length !== rows.length) return null
  if (males.length > L.cap || females.length > L.cap) return null
  return [...males.map((r, i) => [L.male + i, r]), ...females.map((r, i) => [L.female + i, r])]
}

// info = { region, division, schoolId, school, year, grade, section, teacher, subject }
// A term sheet. table = termTable(...) (its `rows` hold every computed value).
function termEdits(kind, { rec, term, table, info, name, testsById, columnHps }) {
  const L = LAYOUT[kind]
  const seats = seatLearners(table.rows, L)
  if (!seats) return null
  const e = headEdits(L, info)
  const label = `${TERM_WORDS[term]} TERM`
  e.set(L.term, label)
  if (L.title) e.set(L.title, `CLASS RECORD - ${label}`)
  const all = compsOf(rec)
  const comps = L.comps
  if (comps.length !== all.length) return null
  // weights, highest possible scores, exam split
  comps.forEach((c, i) => {
    const w = rec.weights[i] / 100
    const wcell = L.weightCells ? `${L.weightCells[i]}${L.weightRow}` : `${c.calc[c.calc.length - 1]}${L.weightRow}`
    e.set(wcell, w)
    if (L.weightLink) e.set(`${L.weightLink[i]}${L.hps}`, { v: w }) // =D12 etc.: shown value, formula kept
    const colsOf = rec.terms[term].cols[c.key]
    const hpsNums = c.input.map((ref, j) => {
      const col = colsOf[j]
      const h = col ? columnHps(col, testsById) : 0
      e.set(`${ref}${L.hps}`, h > 0 ? h : null)
      return h > 0 ? h : 0
    })
    if (c.key !== 'ex') {
      const total = hpsNums.reduce((a, b) => a + b, 0)
      const sum = `SUM(${c.input[0]}${L.hps}:${c.input[c.input.length - 1]}${L.hps})`
      // some templates already hold this sum as a formula (then only the shown value is given); others leave it empty
      e.set(`${c.calc[0]}${L.hps}`, L.hpsTotal ? { f: sum, v: total || '' } : { v: total || '' })
    }
  })
  L.split.forEach((ref, i) => e.set(`${ref}${L.splitRow || L.weightRow}`, rec.split[i]))
  // learners
  const ecrKeys = all.map((c) => c.key)
  for (const [row, r] of seats) {
    e.set(`${L.name}${row}`, name(r.learner))
    comps.forEach((c, ci) => {
      const p = r.parts[ecrKeys[ci]]
      c.input.forEach((ref, j) => {
        const en = p.entries[j]
        e.set(`${ref}${row}`, en ? (en.value !== null ? en.value : en.mark === 'A' ? 0 : null) : null)
      })
      if (c.key === 'ex') {
        const hp = (j) => columnHps(rec.terms[term].cols.ex[j], testsById)
        c.each.forEach((ref, j) => {
          const en = p.entries[j]
          const ok = rec.split[j] > 0 && hp(j) > 0 && en && (en.value !== null || en.mark === 'A')
          e.set(`${ref}${row}`, ok ? Math.round((((en.value || 0) / hp(j)) * rec.split[j] + Number.EPSILON) * 100) / 100 : '')
        })
        const none = kind === 'sshsECR' && rec.weights[ci] === 0 // that template shows nothing for the exam block then
        e.set(`${c.calc[0]}${row}`, p.ps === null || none ? '' : p.ps)
        e.set(`${c.calc[1]}${row}`, p.ws === null || none ? '' : p.ws)
      } else {
        c.calc.forEach((ref, k) => { const v = [p.total, p.ps, p.ws][k]; e.set(`${ref}${row}`, v === null ? '' : v) })
      }
    })
    e.set(`${L.out.initial}${row}`, r.initial === null ? '' : r.initial)
    e.set(`${L.out.grade}${row}`, r.grade === null ? null : r.grade)
    if (L.out.descriptor) e.set(`${L.out.descriptor}${row}`, r.grade === null ? null : r.descriptor)
  }
  return e
}

export async function fillTerm(bytes, { kind, rec, term, table, info, name, testsById, columnHps }) {
  const L = LAYOUT[kind]
  const e = termEdits(kind, { rec, term, table, info, name, testsById, columnHps })
  if (!e) return null
  const zip = openZip(bytes)
  const oldName = await sheetNameOf(bytes)
  const xml = patchSheet(await zip.text('xl/worksheets/sheet1.xml'), e)
  const sheetName = kind === 'gmrcECR' ? `${oldName} T${term}` : oldName.replace(/\d+$/, term)
  return repack(bytes, xml, { sheetName, oldName })
}

// The final grades file. table = finalTable(...).
function finalEdits(kind, { rec, table, info, name }) {
  const L = LAYOUT[kind]
  const seats = seatLearners(table.rows, L)
  if (!seats) return null
  const e = headEdits(L, info)
  const used = rec.termsUsed
  for (const [row, r] of seats) {
    e.set(`${L.name}${row}`, name(r.learner))
    L.terms.forEach((ref, i) => e.set(`${ref}${row}`, used.includes(String(i + 1)) ? fixed(r.terms[i]) : null))
    const shown = r.grade === null ? '' : r.grade
    // the basic template divides by 3, so a subject that skips a term gets the plain grade instead
    e.set(`${L.grade}${row}`, kind === 'FINAL' && used.length < 3 ? { v: shown, drop: true } : shown)
    e.set(`${L.descriptor}${row}`, r.grade === null ? null : r.descriptor)
    if (L.remarks) e.set(`${L.remarks}${row}`, r.remarks || null)
    else e.set(`J${row}`, { v: r.grade === null ? '' : r.grade >= 75 ? 'PASSED' : 'FAILED' })
  }
  if (L.units) { e.set(L.units.terms, used.length); e.set(L.units.per, 1); e.set(L.units.total, used.length) }
  return e
}

export async function fillFinal(bytes, { kind, rec, table, info, name }) {
  const e = finalEdits(kind, { rec, table, info, name })
  if (!e) return null
  const zip = openZip(bytes)
  const xml = patchSheet(await zip.text('xl/worksheets/sheet1.xml'), e)
  return repack(bytes, xml, { sheetName: '', oldName: '' })
}

// One workbook for the whole standard class record (template ECRALL: TERM 1, TERM 2, TERM 3, FINAL, and the hidden Grade Lookup).
// The term sheets compute the grades with formulas, and FINAL takes each learner's name and term grades from the term sheets with
// formulas, so a score changed in Excel carries through. Only for a standard subject with the three terms in use; null otherwise
// (the caller then gives the separate files). tables = { 1, 2, 3 } termTable(...); finalTable = finalTable(...).
export async function fillAll(bytes, { rec, tables, finalTable, info, name, testsById, columnHps }) {
  if (!rec || rec.preset === 'gmrc' || rec.termsUsed.length !== 3) return null
  const zip = openZip(bytes)
  const paths = await sheetPaths(zip)
  const edits = {}
  for (const t of ['1', '2', '3']) {
    const e = termEdits('ECR', { rec, term: t, table: tables[t], info, name, testsById, columnHps })
    if (!e || !paths[`TERM ${t}`]) return null
    edits[paths[`TERM ${t}`]] = e
  }
  const fe = finalEdits('FINAL', { rec, table: finalTable, info, name })
  if (!fe || !paths.FINAL) return null
  edits[paths.FINAL] = fe
  const sheets = {}
  for (const [path, e] of Object.entries(edits)) sheets[path] = patchSheet(await zip.text(path), e)
  return repack(bytes, '', { sheetName: '', oldName: '', sheets })
}

// sheet name -> file inside the package ("TERM 1" -> "xl/worksheets/sheet1.xml")
async function sheetPaths(zip) {
  const wb = await zip.text('xl/workbook.xml')
  const rels = await zip.text('xl/_rels/workbook.xml.rels')
  const target = {}
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]*)"/.exec(m[0])?.[1]
    const to = /\bTarget="([^"]*)"/.exec(m[0])?.[1]
    if (id && to) target[id] = to.replace(/^\/?(xl\/)?/, 'xl/')
  }
  const out = {}
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const nm = /\bname="([^"]*)"/.exec(m[0])?.[1]
    const id = /\br:id="([^"]*)"/.exec(m[0])?.[1]
    if (nm && target[id]) out[nm.replace(/&amp;/g, '&')] = target[id]
  }
  return out
}

export { EXAM_NAMES, compCols }
