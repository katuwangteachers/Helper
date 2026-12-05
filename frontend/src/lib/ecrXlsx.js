// s31: the class record as an Excel .xlsx, one sheet per term and one for the final grades (own writer, no package).
import { writeZip } from './zip.js'
import { summaryRows } from './ecrSheet.js'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const colName = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)))
// styles: 0 plain, 1 bold, 2 box, 3 box heading (bold, centred, shaded), 4 box centred, 5 box band (bold, shaded)
const S = { plain: 0, bold: 1, box: 2, head: 3, mid: 4, band: 5 }

// sheet = { title, lines: [text], table, sign: [text] }
export function sheetXml({ title, lines, table, sign = [] }) {
  const rows = []
  const merges = []
  const cell = (r, c, v, s) => { (rows[r] ||= [])[c] = { v, s } }
  const merge = (r, c, rs, cs, s) => {
    if (rs < 2 && cs < 2) return
    for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) if (i || j) cell(r + i, c + j, '', s)
    merges.push(`${colName(c)}${r + 1}:${colName(c + cs - 1)}${r + rs}`)
  }
  cell(0, 0, title, S.bold)
  lines.forEach((l, i) => cell(1 + i, 0, l, S.plain))
  const start = lines.length + 2
  const taken = new Set()
  table.head.forEach((line, i) => {
    let c = 0
    for (const h of line) {
      while (taken.has(`${i}:${c}`)) c++
      const rs = h.rs || 1, cs = h.cs || 1
      for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) taken.add(`${i + a}:${c + b}`)
      cell(start + i, c, h.t, S.head)
      merge(start + i, c, rs, cs, S.head)
      c += cs
    }
  })
  let r = start + table.head.length
  for (const row of table.body) {
    if (row.band) { cell(r, 0, row.band, S.band); merge(r, 0, 1, row.width, S.band) }
    else row.cells.forEach((v, c) => cell(r, c, v, c === 1 ? S.box : S.mid))
    r++
  }
  r++
  ;(table.summaryLines || summaryRows(table.summary)).forEach((line, i) => { line.forEach((v, c) => cell(r, c + 1, v, i === 0 ? S.head : c === 0 ? S.box : S.mid)); r++ })
  r++
  for (const t of sign) { cell(r, 1, t, S.plain); r++ }

  const data = Array.from(rows, (row, i) => `<row r="${i + 1}">${Array.from(row || [], (x, c) => {
    if (!x) return ''
    const ref = `${colName(c)}${i + 1}`
    if (typeof x.v === 'number' && Number.isFinite(x.v)) return `<c r="${ref}" s="${x.s}"><v>${x.v}</v></c>`
    if (x.v === '' || x.v === null || x.v === undefined) return x.s ? `<c r="${ref}" s="${x.s}"/>` : ''
    return `<c r="${ref}" s="${x.s}" t="inlineStr"><is><t xml:space="preserve">${esc(x.v)}</t></is></c>`
  }).join('')}</row>`).join('')
  const cols = table.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>${cols}</cols><sheetData>${data}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0" footer="0"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`
}

const side = (n) => `<${n} style="thin"><color auto="1"/></${n}>`
export const STYLES = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8E8E8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

// sheets = [{ name, title, lines, table, sign }]
export function ecrWorkbook(sheets) {
  const head = '<?xml version="1.0" encoding="UTF-8"?>'
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
  }
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s) })
  return writeZip(files)
}
