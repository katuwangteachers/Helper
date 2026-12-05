// testresult S5: the Test Result sheet as an Excel .xlsx (own writer, no package, no template file).
// Same layout idea as TR.xlsx sheet "CORRECT RESPONSE": ladder on the left, numbers on the right, signatories under them;
// the mastery level table and the competency analysis go on a second sheet. Values are written (no formulas), so it opens the same everywhere.
import { writeZip } from './zip.js'
import { colName, STYLES as BASE_STYLES } from './ecrXlsx.js'
import { classLabel } from './classes.js'
import { testName } from './tests.js'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// styles from ecrXlsx: 0 plain, 1 bold, 2 box, 3 box heading, 4 box centred, 5 box band; 6 (new here) box, wrapped, top-left
const S = { plain: 0, bold: 1, box: 2, head: 3, mid: 4, band: 5, wrap: 6 }
const STYLES = BASE_STYLES.replace('<cellXfs count="6">', '<cellXfs count="7">')
  .replace('</cellXfs>', '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>')

const blank = (x) => x === null || x === undefined
const pc = (x) => (blank(x) ? '' : `${x}%`)

function grid() {
  const rows = [], merges = []
  const put = (r, c, v, s = S.plain) => { (rows[r] ||= [])[c] = { v, s } }
  const merge = (r, c, cs, s) => { for (let j = 1; j < cs; j++) put(r, c + j, '', s); merges.push(`${colName(c)}${r + 1}:${colName(c + cs - 1)}${r + 1}`) }
  return { rows, merges, put, merge }
}

function sheetXml(g, widths, { landscape = false, drawing = false } = {}) {
  const data = Array.from(g.rows, (row, i) => `<row r="${i + 1}">${Array.from(row || [], (x, c) => {
    if (!x) return ''
    const ref = `${colName(c)}${i + 1}`
    if (typeof x.v === 'number' && Number.isFinite(x.v)) return `<c r="${ref}" s="${x.s}"><v>${x.v}</v></c>`
    if (x.v === '' || blank(x.v)) return x.s ? `<c r="${ref}" s="${x.s}"/>` : ''
    return `<c r="${ref}" s="${x.s}" t="inlineStr"><is><t xml:space="preserve">${esc(x.v)}</t></is></c>`
  }).join('')}</row>`).join('')
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>${cols}</cols><sheetData>${data}</sheetData>${g.merges.length ? `<mergeCells count="${g.merges.length}">${g.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0" footer="0"/><pageSetup paperSize="9" orientation="${landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${drawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>`
}

const pngBytes = (dataUrl) => {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '')
  if (!m) return null
  const bin = atob(m[1]), out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export const SHEET1 = 'CORRECT RESPONSE'
export const SHEET2 = 'MASTERY AND COMPETENCY'

// Cells of both sheets (pure, so tests can read them): { s1, s2 }
export function trGrids({ sheet, school, test, cls, head }) {
  const st = sheet.stats, comp = sheet.competencies
  const a = grid()
  a.put(0, 0, (school.schoolName || '').toUpperCase(), S.bold)
  a.put(1, 0, school.address || '')
  a.put(2, 0, 'TEST RESULT', S.bold)
  a.put(3, 0, testName(test), S.bold)
  a.put(4, 0, [test.subject, cls && classLabel(cls), test.term && `Term ${test.term}`, test.schoolYear && `S.Y. ${test.schoolYear}`].filter(Boolean).join(' · '))
  const H = 6
  ;['Highest Possible Score', 'Frequency Distribution', 'Score (Frequency)', 'No. of Correct Response', '% Mastery', 'Interpretation'].forEach((t, c) => a.put(H, c, t, S.head))
  sheet.ladder.forEach((r, i) => {
    const row = H + 1 + i
    a.put(row, 0, r.score, S.mid); a.put(row, 1, r.f, S.mid); a.put(row, 2, r.d, S.mid)
    a.put(row, 3, blank(r.e) ? '' : r.e, S.mid); a.put(row, 4, pc(r.pct), S.mid); a.put(row, 5, r.text, S.mid)
  })
  const tot = H + 1 + sheet.ladder.length
  a.put(tot, 0, 'TOTAL', S.band); a.put(tot, 1, sheet.totals.f, S.mid); a.put(tot, 2, sheet.totals.d, S.mid)
  a.put(tot, 3, blank(sheet.totals.e) ? '' : sheet.totals.e, S.mid); a.put(tot, 4, '', S.mid); a.put(tot, 5, '', S.mid)

  let r = H
  const kv = (label, val) => { a.put(r, 7, label, S.box); a.put(r, 8, blank(val) ? '' : val, S.mid); r++ }
  kv('Highest Possible Score', st.highestPossible); kv('Highest Score Obtained', st.highest); kv('Lowest Score Obtained', st.lowest)
  kv('Total Cases', st.cases); kv('Total No. of Correct Responses', st.totalCorrect)
  r++; a.put(r, 7, 'COMPUTATION', S.band); a.put(r, 8, '', S.band); r++
  kv('Mean (Score x F / N)', st.mean); kv('Standard Deviation (square root of the mean)', st.sqrtMean)
  kv('Mean Percentage Score', pc(st.mps)); kv('Learners above the mean', pc(st.aboveMean)); kv('Tabulated Mean (MPS / 2 + 50)', st.tabulatedMean)
  for (const b of sheet.bands) kv(`${b.label} (score ${b.from} - ${b.to})`, pc(b.pct))
  r++; a.put(r, 7, 'LEGEND', S.band); a.put(r, 8, '', S.band); r++
  kv('0% - 49%', 'Not Mastered'); kv('50% - 74%', 'Nearly Mastered'); kv('75% - 100%', 'Mastered')
  r++
  a.put(r++, 7, 'Prepared by:'); a.put(r++, 7, (school.teacherName || '').toUpperCase(), S.bold); a.put(r++, 7, school.designation || 'Subject Teacher')
  r++
  a.put(r++, 7, 'Noted:'); a.put(r++, 7, (head || '').toUpperCase(), S.bold); a.put(r++, 7, 'School Head')

  const b = grid()
  b.put(0, 0, 'MASTERY LEVEL FOR TEST RESULTS', S.bold)
  b.put(1, 0, (test.subject || '').toUpperCase(), S.bold)
  ;['Description', "Range of Learner's Score", 'No.', '%'].forEach((t, c) => b.put(2, c, t, S.head))
  sheet.levels.rows.forEach((x, i) => { b.put(3 + i, 0, x.label, S.box); b.put(3 + i, 1, x.range, S.mid); b.put(3 + i, 2, x.count, S.mid); b.put(3 + i, 3, pc(x.pct), S.mid) })
  const lt = 3 + sheet.levels.rows.length
  b.put(lt, 0, 'TOTAL', S.band); b.put(lt, 1, '-', S.mid); b.put(lt, 2, sheet.levels.count, S.mid); b.put(lt, 3, pc(sheet.levels.pct), S.mid)
  let q = lt + 2
  b.put(q++, 0, 'COMPETENCY PERFORMANCE ANALYSIS', S.bold)
  if (comp.rows.length) {
    ;['Item Placement', 'Total Test Items', 'Total Score', 'Mean', 'Mean Percentage Score', 'Variance', 'Standard Deviation', 'Learning Competencies'].forEach((t, c) => b.put(q, c, t, S.head))
    q++
    for (const x of comp.rows) {
      b.put(q, 0, x.placement, S.wrap); b.put(q, 1, x.totalItems, S.mid); b.put(q, 2, x.totalScore, S.mid); b.put(q, 3, x.mean, S.mid)
      b.put(q, 4, pc(x.meanPct), S.mid); b.put(q, 5, x.variance, S.mid); b.put(q, 6, x.sd, S.mid); b.put(q, 7, `${x.code ? `${x.code} ` : ''}${x.name}`, S.wrap)
      q++
    }
  }
  q++
  b.put(q, 0, comp.conclusion || '', S.wrap); b.merge(q, 0, 8, S.wrap)
  return { s1: a, s2: b, ladderStart: H + 1 }
}

// -> Uint8Array of the .xlsx
export function trWorkbook(input) {
  const { s1, s2 } = trGrids(input)
  const seal = pngBytes(input.school?.logo)
  const head = '<?xml version="1.0" encoding="UTF-8"?>'
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${seal ? '<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ''}<Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="${SHEET1}" sheetId="1" r:id="rId1"/><sheet name="${SHEET2}" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
    'xl/worksheets/sheet1.xml': sheetXml(s1, [20, 14, 14, 16, 12, 20, 3, 46, 16], { drawing: !!seal }),
    'xl/worksheets/sheet2.xml': sheetXml(s2, [34, 16, 12, 10, 14, 10, 12, 60], { landscape: true }),
  }
  if (seal) {
    files['xl/worksheets/_rels/sheet1.xml.rels'] = `${head}<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`
    files['xl/drawings/_rels/drawing1.xml.rels'] = `${head}<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/image" Target="../media/seal.png"/></Relationships>`
    files['xl/media/seal.png'] = seal
    // seal sits top right, beside the title lines (column H, row 1), about 0.8 inch square
    files['xl/drawings/drawing1.xml'] = `${head}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${rel}"><xdr:oneCellAnchor><xdr:from><xdr:col>7</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="731520" cy="731520"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="School seal"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="731520" cy="731520"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`
  }
  return writeZip(files)
}
