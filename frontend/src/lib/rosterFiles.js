// Read a class list from a file: LIS School Form 1 (SF1) for Elementary, Junior High or Senior High
// (.xls or .xlsx), the Class Master List (.docx), a plain Excel list, or CSV/text.
// Names and LRNs are taken exactly as written in the file (only extra spaces are removed).
// Everything here is plain JavaScript with no packages, so it works offline.
import { openZip, writeZip } from './zip.js'
import { readXls } from './xls.js'
import { readXlsx } from './xlsx.js'
import { parseRoster, cleanLrn, normalizeSex, normalizeEthnicity, GRADES } from './classes.js'

const squash = (s) => String(s ?? '').replace(/[\s ]+/g, ' ').trim()

// ---------- names ----------
const NO_MIDDLE = new Set(['-', '--', '.', 'n/a', 'na', 'none', 'no middle name'])
const titleIfShouting = (s) => {
  const t = squash(s)
  return t && t === t.toUpperCase() && /[A-Z]/.test(t)
    ? t.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    : t
}

// DepEd lists write a name as "LAST, FIRST, MIDDLE". Files from real schools are not always tidy,
// so these forms are understood too:  "LAST. FIRST MIDDLE" (period instead of comma),
// "LAST, FIRST MIDDLE" (no second comma) and "LAST FIRST MIDDLE" (no comma at all).
// Returns { lastName, firstName, middleName, note }. `note` is set when the split is a guess.
export function parseDepEdName(raw) {
  const s = squash(raw)
  if (!s) return { lastName: '', firstName: '', middleName: '', note: '' }
  let parts, note = ''
  if (s.includes(',')) {
    parts = s.split(',').map(squash).filter(Boolean)
  } else {
    const dot = /^(.{3,}?)\.\s+(.+)$/.exec(s)
    if (dot && !/^(ma|mr|mrs|ms|jr|sr|st|dr)$/i.test(dot[1])) { parts = [squash(dot[1]), squash(dot[2])]; note = 'Name had a period instead of a comma. Check it.' }
    else {
      const w = s.split(' ')
      parts = [w[0], w.slice(1).join(' ')].filter(Boolean)
      note = w.length > 1 ? 'Name has no comma. Check last, first and middle name.' : ''
    }
  }
  const lastName = parts[0] || ''
  const firstName = parts[1] || ''
  let middleName = parts.slice(2).join(' ')
  if (NO_MIDDLE.has(middleName.toLowerCase())) middleName = ''
  if (parts.length === 2 && !note) {
    const words = firstName.split(' ')
    if (words.length >= 3) note = 'No comma before the middle name. Check it.'
  }
  return { lastName, firstName, middleName, note }
}

// An ethnicity column holds the name of the ethnic group, kept as written (IP / Non-IP are still understood); empty, a dash or Non-IP means none.
const ethOf = (v) => normalizeEthnicity(v)

function makeRow({ name, last, first, middle, lrn, sex, ethnicity }) {
  let r
  if (name) { const p = parseDepEdName(name); r = { lastName: p.lastName, firstName: p.firstName, middleName: p.middleName }; var note = p.note }
  else {
    const mid = squash(middle)
    r = { lastName: squash(last), firstName: squash(first), middleName: NO_MIDDLE.has(mid.toLowerCase()) ? '' : mid }
  }
  const lrnClean = cleanLrn(lrn)
  const warn = []
  if (!r.firstName) warn.push('No first name')
  if (lrnClean && lrnClean.length !== 12) warn.push('LRN is not 12 digits')
  if (!lrnClean) warn.push('No LRN')
  if (note) warn.push(note)
  return { ...r, lrn: lrnClean, sex: normalizeSex(sex), ethnicity: ethOf(ethnicity), warning: warn.join('. ') }
}

// ---------- info about the class (from the top of the file) ----------
function gradeValue(text) {
  const t = squash(text)
  if (/kinder|^k$/i.test(t)) return 'K'
  const m = /(\d{1,2})/.exec(t)
  if (!m) return ''
  return GRADES.some((g) => g.value === String(+m[1])) ? String(+m[1]) : ''
}
const schoolYearValue = (t) => { const m = /(\d{4})\s*[-–]\s*(\d{4})/.exec(t || ''); return m ? `${m[1]}-${m[2]}` : '' }

// ---------- a table of cells (Excel) ----------
const up = (v) => squash(v).toUpperCase()
const COLS = {
  lrn: (t) => /\bLRN\b|LEARNER REFERENCE/.test(t) && !/CONTACT|PARENT|GUARDIAN/.test(t),
  last: (t) => /^(LAST ?NAME|SURNAME|FAMILY NAME)\b/.test(t),
  first: (t) => /^(FIRST ?NAME|GIVEN NAME)\b/.test(t),
  middle: (t) => /^(MIDDLE ?NAME|MIDDLE|MI|MIDDLE INITIAL)\b/.test(t),
  name: (t) => /^(NAME|FULL ?NAME|LEARNERS? ?NAME|STUDENT ?NAME|LEARNER|STUDENT)\b/.test(t) && !/GUARDIAN|PARENT|FATHER|MOTHER/.test(t),
  sex: (t) => /^(SEX|GENDER)\b/.test(t),
  ethnicity: (t) => /^(ETHNICITY|ETHNIC GROUP|IP\b|INDIGENOUS)/.test(t),
}

function findHeader(rows) {
  for (let r = 0; r < Math.min(40, rows.length); r++) {
    const row = rows[r] || []
    const cols = {}
    row.forEach((cell, c) => {
      const t = up(cell)
      if (!t) return
      for (const k of Object.keys(COLS)) if (cols[k] === undefined && COLS[k](t)) { cols[k] = c; break }
    })
    const hasName = cols.name !== undefined || (cols.last !== undefined && cols.first !== undefined)
    if (hasName && (cols.lrn !== undefined || cols.sex !== undefined)) return { r, cols }
    if (cols.last !== undefined && cols.first !== undefined) return { r, cols }
  }
  return null
}

// label in one cell, value in the next filled cell to the right (or after a colon in the same cell)
function metaValue(rows, limit, test) {
  for (let r = 0; r < Math.min(limit, rows.length); r++) {
    const row = rows[r] || []
    for (let c = 0; c < row.length; c++) {
      const t = squash(row[c])
      if (!t) continue
      const m = test(t)
      if (m === false) continue
      if (typeof m === 'string' && m) return m
      for (let k = c + 1; k < row.length; k++) if (squash(row[k])) return squash(row[k])
    }
  }
  return ''
}
const label = (re) => (t) => {
  const m = re.exec(t)
  if (!m) return false
  const rest = squash(t.slice(m[0].length).replace(/^\s*:\s*/, ''))
  return rest
}

function readGrid(rows) {
  const h = findHeader(rows)
  if (!h) return null
  const { cols } = h
  const info = {
    schoolName: metaValue(rows, h.r, label(/^school name\b/i)),
    schoolId: metaValue(rows, h.r, label(/^school id\b/i)),
    schoolYear: schoolYearValue(metaValue(rows, h.r, label(/^school year\b/i))),
    grade: gradeValue(metaValue(rows, h.r, label(/^grade level\b/i))),
    section: metaValue(rows, h.r, label(/^section\b/i)),
    adviser: metaValue(rows, h.r, label(/^(class )?adviser\b/i)),
    track: metaValue(rows, h.r, label(/^(track(\s*\/\s*strand)?|strand)\b/i)),
    semester: metaValue(rows, h.r, label(/^semester\b/i)),
  }
  const out = []
  let block = 'M' // SF1 lists boys first, then "TOTAL MALE", then girls
  const get = (row, k) => (cols[k] === undefined ? '' : row[cols[k]] ?? '')
  for (let r = h.r + 1; r < rows.length; r++) {
    const row = rows[r] || []
    const joined = row.map(squash).join(' ')
    if (/<=+|\bTOTAL\b|\bCOMBINED\b/i.test(joined)) { if (/TOTAL MALE/i.test(joined)) block = 'F'; if (/COMBINED/i.test(joined)) break; continue }
    const name = cols.name !== undefined ? squash(get(row, 'name')) : ''
    const last = squash(get(row, 'last')), first = squash(get(row, 'first'))
    if (!name && !last && !first) continue
    if (name && !/\p{L}/u.test(name)) continue
    if (up(name) === 'NAME' || up(last) === 'LAST NAME') continue // second header row (Senior High)
    if (/^(MALE|FEMALE)$/i.test(name)) { block = /^F/i.test(name) ? 'F' : 'M'; continue }
    const sex = normalizeSex(get(row, 'sex')) || block
    out.push(makeRow({ name: cols.name !== undefined && name ? name : '', last, first, middle: get(row, 'middle'), lrn: get(row, 'lrn'), sex, ethnicity: get(row, 'ethnicity') }))
  }
  return { rows: out, info, kind: cols.name !== undefined && cols.last === undefined ? 'sf1' : 'excel' }
}

// ---------- Word: Class Master List ----------
const unxml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&')

function paragraphText(xml) {
  let out = ''
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>|<w:cr\b[^>]*\/>/g)) {
    out += m[1] !== undefined ? unxml(m[1]) : m[0].startsWith('<w:tab') ? '\t' : '\n'
  }
  return out
}
const paragraphsOf = (xml) => [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map((m) => paragraphText(m[0]))

function docInfo(lines) {
  const info = { schoolName: '', schoolId: '', schoolYear: '', grade: '', section: '', adviser: '', track: '', semester: '' }
  const seen = new Set()
  const L = lines.map((l) => l.split('\n').map(squash)).flat().filter((l) => l && !seen.has(l) && seen.add(l))
  for (let i = 0; i < L.length; i++) {
    const line = L[i]
    let m
    if ((m = /^grade\s*:\s*(.*?)(?=\s+adviser\s*:|$)/i.exec(line))) info.grade = gradeValue(m[1]) || info.grade
    else if (!info.grade && (m = /^grade\s*(\d{1,2}|k|kinder\w*)\s*[-–:]?\s*(.*)$/i.exec(line))) { info.grade = gradeValue(m[1]); info.section ||= squash(m[2]) }
    if ((m = /adviser\s*:\s*(.*)$/i.exec(line))) info.adviser = squash(m[1])
    if ((m = /^section\s*:\s*(.*?)(?=\s+building|$)/i.exec(line))) info.section = squash(m[1])
    if (!info.schoolYear) info.schoolYear = schoolYearValue(line)
    if ((m = /^(?:academic\s+)?(?:track|strand)\s*:\s*(.+)$/i.exec(line))) info.track ||= squash(m[1])
    if ((m = /^semester\s*:\s*(.+)$/i.exec(line))) info.semester = squash(m[1])
    if (/^(class\s+)?adviser$/i.test(line) && i > 0 && !info.adviser) info.adviser = L[i - 1]
  }
  return info
}

async function readDocx(buf) {
  const z = openZip(buf)
  const xml = await z.text('word/document.xml')
  if (!xml) throw new Error('NOT_DOCX')
  const body = xml.slice(xml.indexOf('<w:body'))
  const firstTable = body.indexOf('<w:tbl>') >= 0 ? body.indexOf('<w:tbl>') : body.search(/<w:tbl[\s>]/)
  if (firstTable < 0) throw new Error('NO_TABLE')
  const info = docInfo(paragraphsOf(body.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, '')))
  const rows = []
  const tables = [...body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map((m) => m[0])
  for (const t of tables) {
    for (const tr of t.matchAll(/<w:tr[\s>][\s\S]*?<\/w:tr>/g)) {
      const cells = [...tr[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => squash(paragraphsOf(c[0]).join(' ')))
      if (cells.length < 4) continue
      const [lrnM, nameM, lrnF, nameF] = cells
      if (/^lrn$/i.test(lrnM) || /^male$/i.test(nameM) || /^female$/i.test(nameF)) continue
      if (nameM) rows.push(makeRow({ name: nameM, lrn: lrnM, sex: 'M' }))
      if (nameF) rows.push(makeRow({ name: nameF, lrn: lrnF, sex: 'F' }))
    }
  }
  return { rows, info, kind: 'docx' }
}

// ---------- the one entry point ----------
// Returns { kind: 'sf1'|'excel'|'docx'|'text', rows, info }. Throws Error with a plain message.
export async function readRosterFile(buf, fileName = '') {
  const name = String(fileName).toLowerCase()
  const bytes = new Uint8Array(buf)
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  const emptyInfo = { schoolName: '', schoolId: '', schoolYear: '', grade: '', section: '', adviser: '', track: '', semester: '' }
  try {
    if (name.endsWith('.doc') && !name.endsWith('.docx')) throw new Error('OLD_DOC')
    if (name.endsWith('.docx')) return await readDocx(bytes)
    if (isOle || name.endsWith('.xls')) {
      return pickSheet(readXls(bytes), 'xls')
    }
    if (isZip && /\.(xlsx|xlsm)$/.test(name)) return pickSheet(await readXlsx(bytes), 'xlsx')
    if (isZip) { // unknown extension: try Word first, then Excel
      try { return await readDocx(bytes) } catch { return pickSheet(await readXlsx(bytes), 'xlsx') }
    }
  } catch (e) {
    if (e.message === 'NO_TABLE') throw new Error('No learner table found in that Word file. Use a Class Master List (LRN and MALE | LRN and FEMALE).')
    if (e.noLearners) throw e
    if (e.message === 'OLD_DOC') throw new Error('Old .doc files cannot be read. In Word, choose Save As and pick .docx.')
    throw new Error('Could not read that file. Is it a damaged or password-protected file?')
  }
  // CSV / text
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '')
  const parsed = parseRoster(text)
  return { kind: 'text', rows: parsed.rows.map((r) => ({ ...r, warning: r.warning })), info: emptyInfo }
}

function pickSheet(sheets, ext) {
  const order = [...sheets].sort((a, b) => /sf.?1|school_?form_?1/i.test(b.name) - /sf.?1|school_?form_?1/i.test(a.name))
  for (const sh of order) {
    const g = readGrid(sh.rows)
    if (g && g.rows.length) return g
  }
  const err = new Error('NO_LEARNERS')
  err.noLearners = true
  err.message = 'No learner list found in that file. I look for a header row with LRN and NAME (or Last name and First name).'
  throw err
}

// ---------- same-class check ----------
const sameKey = (grade, section) => `${grade}|${squash(section).toLowerCase()}`
export function findClassFor(info, classes) {
  if (!info?.grade || !info?.section) return null
  return classes.find((c) => sameKey(String(c.grade), c.section) === sameKey(info.grade, info.section)) || null
}
export const niceClassFromInfo = (info) => ({ grade: info.grade, section: titleIfShouting(info.section), adviser: titleIfShouting(info.adviser) })

// ---------- templates ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const fullName = (l) => [l.lastName, l.firstName, l.middleName].map(squash).filter(Boolean).join(', ')
const fileSafe = (s) => squash(s).replace(/[^\w.-]+/g, '_')

// One-sheet .xlsx package (inline strings, a bold style as s="1"). Used by the Excel and SF1 templates.
export function xlsxFile(sheetName, colsXml, rowsXml) {
  return writeZip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${colsXml}<sheetData>${rowsXml}</sheetData></worksheet>`,
  })
}

// Excel template: columns Last name, First name, Middle name, LRN, Sex, Ethnicity (the ethnic group; blank if none) (LRN stored as text).
export function makeExcelTemplate(learners = []) {
  const head = ['Last name', 'First name', 'Middle name', 'LRN', 'Sex', 'Ethnicity']
  const ethText = (v) => normalizeEthnicity(v)
  const list = learners.length ? learners.map((l) => [l.lastName, l.firstName, l.middleName, l.lrn, l.sex, ethText(l.ethnicity)]) : [['Dela Cruz', 'Juan', 'Santos', '123456789012', 'M', ''], ['Reyes', 'Maria', 'Lopez', '123456789013', 'F', 'Ata-Manobo']]
  const col = (i) => String.fromCharCode(65 + i)
  const rowsXml = [head, ...list].map((row, r) =>
    `<row r="${r + 1}">${row.map((v, c) => `<c r="${col(c)}${r + 1}" t="inlineStr"${r === 0 ? ' s="1"' : ''}><is><t>${esc(v)}</t></is></c>`).join('')}</row>`).join('')
  return xlsxFile('Learners', `<cols><col min="1" max="3" width="22" customWidth="1"/><col min="4" max="4" width="16" customWidth="1"/><col min="5" max="5" width="8" customWidth="1"/><col min="6" max="6" width="12" customWidth="1"/></cols>`, rowsXml)
}
export const excelTemplateName = (cls) => `learners-${fileSafe(cls || 'template')}.xlsx`

// SF1 template: the LIS School Form 1 layout (class details on top, then LRN | NAME | SEX, boys, TOTAL MALE,
// girls, TOTAL FEMALE, COMBINED). It is filled with the open class and is read back by the same SF1 reader.
// Each class detail has its own row (label in column A, value in column B), so an empty value never borrows the next label.
export function makeSf1Template({ schoolId = '', schoolName = '', schoolYear = '', grade = '', section = '', adviser = '', learners = [] } = {}) {
  const gradeText = grade ? (String(grade).toUpperCase() === 'K' ? 'Kindergarten' : `Grade ${grade}`) : ''
  const boys = learners.filter((l) => l.sex !== 'F'), girls = learners.filter((l) => l.sex === 'F')
  const name = (l) => fullName(l).toUpperCase()
  const rows = [] // each row: array of [text, bold]
  const add = (...cells) => rows.push(cells)
  add(['School Form 1 (SF 1) School Register', true])
  add()
  add(['School ID', true], [schoolId])
  add(['School Name', true], [schoolName])
  add(['School Year', true], [schoolYear])
  add(['Grade Level', true], [gradeText])
  add(['Section', true], [section])
  add(['Adviser', true], [adviser])
  add()
  add(['LRN', true], ['NAME (Last Name, First Name, Middle Name)', true], ['SEX (M/F)', true], ['BIRTH DATE (mm/dd/yyyy)', true], ['AGE as of June 1', true], ['REMARKS', true])
  const block = (list, total) => {
    const n = Math.max(list.length, 10)
    for (let i = 0; i < n; i++) add([list[i]?.lrn || ''], [list[i] ? name(list[i]) : ''], [list[i] ? (total === 'MALE' ? 'M' : 'F') : ''])
    add([''], [`<=== TOTAL ${total}`, true], [String(list.length), true])
  }
  block(boys, 'MALE')
  block(girls, 'FEMALE')
  add([''], ['<=== COMBINED', true], [String(learners.length), true])
  const col = (i) => String.fromCharCode(65 + i)
  const rowsXml = rows.map((row, r) =>
    `<row r="${r + 1}">${row.map(([v, bold], c) => (v === '' ? '' : `<c r="${col(c)}${r + 1}" t="inlineStr"${bold ? ' s="1"' : ''}><is><t>${esc(v)}</t></is></c>`)).join('')}</row>`).join('')
  return xlsxFile('SF1', '<cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="46" customWidth="1"/><col min="3" max="3" width="11" customWidth="1"/><col min="4" max="4" width="24" customWidth="1"/><col min="5" max="5" width="16" customWidth="1"/><col min="6" max="6" width="18" customWidth="1"/></cols>', rowsXml)
}
export const sf1TemplateName = (cls) => `SF1-${fileSafe(cls || 'template')}.xlsx`

// Word template: the Class Master List (header, then LRN and MALE | LRN and FEMALE).
export function makeMasterListDocx({ grade = '', section = '', adviser = '', schoolYear = '', learners = [] } = {}) {
  const boys = learners.filter((l) => l.sex !== 'F'), girls = learners.filter((l) => l.sex === 'F')
  const n = Math.max(boys.length, girls.length, 10)
  const p = (t, bold) => `<w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`
  const cell = (t, bold, w) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${p(t, bold)}</w:tc>`
  const row = (a, b, c, d, bold) => `<w:tr>${cell(a, bold, 1800)}${cell(b, bold, 3200)}${cell(c, bold, 1800)}${cell(d, bold, 3200)}</w:tr>`
  const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')
  const rows = [row('LRN', 'MALE', 'LRN', 'FEMALE', true)]
  for (let i = 0; i < n; i++) rows.push(row(boys[i]?.lrn || '', boys[i] ? fullName(boys[i]) : '', girls[i]?.lrn || '', girls[i] ? fullName(girls[i]) : '', false))
  const doc = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p('CLASS MASTER LIST', true)}${p(`Grade: ${grade}    Adviser: ${adviser}`)}${p(`Section: ${section}`)}${p(schoolYear ? `SY ${schoolYear}` : 'SY')}<w:tbl><w:tblPr><w:tblW w:w="10000" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders></w:tblPr>${rows.join('')}</w:tbl><w:p/><w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`
  return writeZip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': doc,
  })
}
export const masterListTemplateName = (cls) => `class-master-list-${fileSafe(cls || 'template')}.docx`
