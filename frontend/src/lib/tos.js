// Table of Specification (TOS): read a teacher's TOS file or pasted table, match its columns, and turn it into
// the competency rows of a test. Also the TOS template and the TOS export. Pure helpers, no storage.
// Reads: .xlsx, .xls, .docx (finds the TOS table among the tables), .pdf with text (lib/tosPdf.js), .csv/.tsv/.txt and pasted text. Old .doc is not read (save as .docx, or copy the table and paste it).
import { readXls } from './xls.js'
import { readXlsx } from './xlsx.js'
import { openZip } from './zip.js'
import { splitLine } from './classes.js'
import { xlsxFile } from './rosterFiles.js'
import { LEVELS, MAX_ITEMS, emptyCompetency, itemsToText, mergedCompetencies, parseItemRanges, splitCode, totalItems, testName } from './tests.js'

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim()
const colLetter = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s }

// ---- cognitive levels (words teachers use for the same six levels) ----
const LEVEL_WORDS = {
  remembering: 'Remembering', remember: 'Remembering', knowledge: 'Remembering', recall: 'Remembering',
  understanding: 'Understanding', understand: 'Understanding', comprehension: 'Understanding',
  applying: 'Applying', apply: 'Applying', application: 'Applying',
  analyzing: 'Analyzing', analyze: 'Analyzing', analysis: 'Analyzing', analysing: 'Analyzing',
  evaluating: 'Evaluating', evaluate: 'Evaluating', evaluation: 'Evaluating',
  creating: 'Creating', create: 'Creating', creation: 'Creating', synthesis: 'Creating',
}
// "Remembering (Knowledge)" -> Remembering. Anything else (for example "DOK 2") -> '' (left empty).
export const levelOf = (s) => {
  for (const w of norm(s).split(' ')) if (LEVEL_WORDS[w]) return LEVEL_WORDS[w]
  return ''
}

// ---- reading a file or pasted text into a grid of text cells ----
function detectDelimiter(text) {
  const first = text.split(/\r?\n/).find((l) => l.trim()) || ''
  if (first.includes('\t')) return '\t'
  const c = (first.match(/,/g) || []).length, s = (first.match(/;/g) || []).length
  if (!c && !s) return null
  return c >= s ? ',' : ';'
}
export function gridFromText(text) {
  const t = String(text ?? '').replace(/^﻿/, '')
  const d = detectDelimiter(t)
  return t.split(/\r?\n/).filter((l) => l.trim()).map((l) => splitLine(l, d).map(squash))
}

const cellCount = (rows) => rows.reduce((n, r) => n + r.filter((c) => squash(c)).length, 0)

const unxml = (x) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&')
const cellText = (xml) => unxml(xml.replace(/<w:tab\/>/g, ' ').replace(/<\/w:p>/g, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()

// A Word file can hold many tables (a test paper has one per question). The one that looks like a TOS is used:
// a header row with a competency column and item placement or counts. Throws NO_TOS_TABLE when there is none.
export async function readDocxTos(bytes) {
  const z = openZip(bytes)
  const xml = await z.text('word/document.xml')
  if (!xml) throw new Error('NOT_DOCX')
  let best = null
  for (const m of xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)) {
    const grid = [...m[0].matchAll(/<w:tr[\s>][\s\S]*?<\/w:tr>/g)].map((tr) => [...tr[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => cellText(c[0])))
    if (grid.length < 2) continue
    const d = detectColumns(grid)
    const ok = d.found && d.map.name >= 0 && (d.map.items !== -1 || d.map.count >= 0)
    if (ok && (!best || grid.length > best.length)) best = grid
  }
  if (!best) throw new Error('NO_TOS_TABLE')
  return best
}

// Returns { grid, kind }. Throws Error with a plain message.
export async function readTosFile(buf, fileName = '') {
  const name = String(fileName).toLowerCase()
  const bytes = new Uint8Array(buf)
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (/\.pdf$/.test(name) || (bytes[0] === 0x25 && bytes[1] === 0x50)) {
    const { readPdfGrid } = await import('./tosPdf.js')
    return { grid: await readPdfGrid(bytes), kind: 'pdf' }
  }
  if (/\.doc$/.test(name) || (isOle && !name.endsWith('.xls'))) {
    throw new Error('Old Word (.doc) files cannot be read here. Save the file as .docx (Word: File, Save As), or copy the TOS table and paste it in the box below.')
  }
  if (name.endsWith('.docx')) {
    try { return { grid: await readDocxTos(bytes), kind: 'word' } } catch (e) {
      if (e.message === 'NO_TOS_TABLE') throw new Error('No TOS table found in that Word file. I look for a table with a competency column and item placement. You can copy the table and paste it instead.')
      throw new Error('Could not read that Word file. Is it damaged? You can copy the table and paste it instead.')
    }
  }
  let sheets = null, kind = 'excel'
  try {
    if (isOle || name.endsWith('.xls')) sheets = readXls(bytes)
    else if (isZip) sheets = await readXlsx(bytes)
  } catch {
    throw new Error('Could not read that file. Is it damaged or password-protected? You can paste the table instead.')
  }
  if (sheets) {
    const best = [...sheets].sort((a, b) => cellCount(b.rows) - cellCount(a.rows))[0]
    const grid = (best?.rows || []).map((r) => r.map(squash))
    if (!cellCount(grid)) throw new Error('That Excel file has no cells with text.')
    return { grid, kind }
  }
  const grid = gridFromText(new TextDecoder('utf-8').decode(bytes))
  if (!grid.length) throw new Error('That file is empty.')
  return { grid, kind: 'text' }
}

// ---- finding the columns ----
// Which kind of column a header cell names: name, code, items (item placement), count (number of items), level, levelcol.
export function headerKind(cell) {
  const t = norm(cell)
  if (!t) return null
  if (LEVEL_WORDS[t]) return 'levelcol'
  if (/^(no|number|num|total|count)( of)? items?( count)?$/.test(t) || /^items? (count|total)$/.test(t) || /^# of items$/.test(t) || /^# items$/.test(t)) return 'count'
  if (/^(test )?items?( (placement|numbers?|nos?|#))?$/.test(t) || /placement/.test(t) || /^item (no|numbers?|#)/.test(t)) return 'items'
  if (/\bcode\b/.test(t)) return 'code'
  if (/bloom|cognitive|^levels?$|^domain$|^dimension$|^process$/.test(t)) return 'level'
  if (/competenc|objective|learning|topic|skill|melc|content|lesson/.test(t)) return 'name'
  return null
}

// -> { headerRow, headers[], map: {name, code, items, count, level} (column index, -1 none, items may be 'levels'), levelCols[], found }
export function detectColumns(grid) {
  const width = Math.max(1, ...grid.map((r) => r.length))
  let best = null
  for (let r = 0; r < Math.min(grid.length, 40); r++) {
    const kinds = grid[r].map(headerKind)
    const hasName = kinds.includes('name')
    const others = kinds.filter((k) => k && k !== 'name').length
    if (hasName && others >= 1) { best = { r, kinds }; break }
  }
  const headerRow = best ? best.r : 0
  const headers = Array.from({ length: width }, (_, i) => squash(grid[headerRow]?.[i]) || `Column ${colLetter(i)}`)
  const map = { name: -1, code: -1, items: -1, count: -1, level: -1 }
  const levelCols = []
  if (best) {
    best.kinds.forEach((k, i) => {
      if (k === 'levelcol') levelCols.push(i)
      else if (k && map[k] === -1) map[k] = i
    })
    if (map.items === -1 && levelCols.length) map.items = 'levels'
  }
  return { headerRow, headers, map, levelCols, found: !!best }
}

// ---- turning rows into competencies ----
const cleanCell = (v) => squash(v).replace(/^(\d+)\.0+$/, '$1')

// cfg = { headerRow, map, levelCols }. -> { rows: [{ name, code, level, items, count, max, problems[], note }], total, notes[] }
// `total` is the highest item number (or the number of items when only counts were given).
export function buildTos(grid, cfg) {
  const { headerRow, map, levelCols = [] } = cfg
  const rows = [], notes = []
  let next = 1, total = 0
  const pushRow = (base, itemsText, level, countCell, derive) => {
    let items = [], problems = []
    if (itemsText) {
      const p = parseItemRanges(itemsText, MAX_ITEMS)
      items = p.items; problems = p.problems
    } else if (derive && countCell > 0) {
      items = Array.from({ length: countCell }, (_, i) => next + i)
    }
    if (items.length) next = Math.max(next, Math.max(...items) + 1)
    total = Math.max(total, ...items, 0)
    const row = { ...base, level, items: itemsToText(items), count: items.length, max: items.length ? Math.max(...items) : 0, problems, note: '' }
    if (itemsText && countCell > 0 && !problems.length && items.length !== countCell) row.note = `says ${countCell} items but lists ${items.length}`
    else if (!itemsText && items.length) row.note = 'no item numbers given, worked out from the count (in order)'
    else if (!items.length && !problems.length) row.note = 'no item numbers'
    rows.push(row)
  }
  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] || []
    const cell = (i) => (typeof i === 'number' && i >= 0 ? cleanCell(row[i]) : '')
    let base = splitCode({ name: cell(map.name), code: cell(map.code) })
    if (!base.name && !base.code) continue
    if (/^(grand |sub ?)?total\b/i.test(base.name)) continue
    base = { name: base.name || base.code, code: base.code }
    const n = Number(cell(map.count))
    const count = Number.isInteger(n) && n > 0 ? n : 0
    if (map.items === 'levels') {
      const hit = levelCols.map((j) => ({ j, text: cell(j) })).filter((x) => x.text)
      if (!hit.length) pushRow(base, '', '', count, true)
      else hit.forEach((x) => pushRow(base, x.text, levelOf(grid[headerRow]?.[x.j]), 0, false))
    } else {
      pushRow(base, cell(map.items), levelOf(cell(map.level)), count, true)
    }
  }
  const bad = rows.filter((r) => r.problems.length)
  bad.forEach((r) => notes.push(`${r.name}: ${r.problems[0]}`))
  rows.filter((r) => r.note).forEach((r) => notes.push(`${r.name}: ${r.note}.`))
  return { rows, total, notes }
}

// Test competency rows from the built rows (only valid item numbers are kept, problems are in the notes).
export const toCompetencies = (rows) => rows.map((r) => ({ ...emptyCompetency(), name: r.name, code: r.code, level: LEVELS.includes(r.level) ? r.level : '', items: r.items }))

// ---- template and export (.xlsx) ----
const HEAD = ['Competency', 'Code', 'Item placement', 'No. of items', 'Cognitive level', '% of test']
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function sheet(lines) { // lines: array of [array of text, bold]
  const rowsXml = lines.map(([cells, bold], r) =>
    `<row r="${r + 1}">${cells.map((v, c) => (v === '' ? '' : `<c r="${colLetter(c)}${r + 1}" t="inlineStr"${bold ? ' s="1"' : ''}><is><t>${esc(v)}</t></is></c>`)).join('')}</row>`).join('')
  const cols = '<cols><col min="1" max="1" width="52" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/><col min="3" max="3" width="18" customWidth="1"/><col min="4" max="4" width="13" customWidth="1"/><col min="5" max="5" width="18" customWidth="1"/><col min="6" max="6" width="10" customWidth="1"/></cols>'
  return xlsxFile('TOS', cols, rowsXml)
}

export function makeTosTemplate() {
  return sheet([
    [['Table of Specification'], true],
    [['Fill the table. Keep the header row. Item placement can be like 1-5, 8. Delete the example rows.'], false],
    [[], false],
    [HEAD.slice(0, 5), true],
    [['Identifies fractions equal to one half', 'M3NS-Ic-1', '1-5', '5', 'Remembering'], false],
    [['Solves word problems about addition of fractions', 'M3NS-Id-2', '6-10, 15', '6', 'Applying'], false],
  ])
}
export const tosTemplateName = () => 'TOS-template.xlsx'

export function makeTosExport(test, info = {}) {
  const total = totalItems(test)
  const list = mergedCompetencies(test).list
  const sub = [testName(test), test.subject, info.classLabel, `Term ${test.term}`, info.schoolYear ? `SY ${info.schoolYear}` : ''].map(squash).filter(Boolean).join(' | ')
  const lines = [[['Table of Specification'], true], [[sub], false], [[], false], [HEAD, true]]
  let sum = 0
  for (const c of list) {
    sum += c.items.length
    lines.push([[c.name, c.code, itemsToText(c.items), String(c.items.length), c.level, total ? `${Math.round((c.items.length / total) * 1000) / 10}%` : ''], false])
  }
  lines.push([['TOTAL', '', '', String(sum), '', total ? `${Math.round((sum / total) * 1000) / 10}%` : ''], true])
  return sheet(lines)
}
export const tosExportName = (test) => `TOS-${squash(testName(test)).replace(/[^\w.-]+/g, '_')}.xlsx`
