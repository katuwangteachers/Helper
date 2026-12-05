// results S1c: "Save package" uses the DepEd TR.xlsx template itself (templates/TR.xlsx): its look, fonts, merges, logos and print setup are kept and
// the test's numbers are written into it. The parts TR.xlsx does not have go on extra sheets after it:
//   STUDENTS RAW SCORES, ITEM ANALYSIS, PASSING AND SCORE SPREAD, COMPETENCY FOLLOW-UP.
// Pure (the template bytes are passed in, so this runs in node tests too). Values are written, no formulas, so every program shows the same numbers.
import { openZip, writeZip } from './zip.js'
import { patchSheet } from './ecrTemplate.js'
import { headerLines, composeAddress } from './school.js'
import { classLabel } from './classes.js'
import { testName } from './tests.js'
import { packageGrids, STYLES, sheetXml, pngBytes } from './resultsPackage.js'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const blank = (x) => x === null || x === undefined
const TEXT = { 'NOT MASTERED': 'Not Mastered', 'NEARLY MASTERED': 'Nearly Mastered', MASTERED: 'Mastered' }
const TOP = 60 // the template has rows for the scores 60 down to 0: score s is on row 63 - s
const V = (v) => ({ v: blank(v) ? '' : v, drop: true }) // write the value and drop the template's formula
const HEIGHT = 24.95

// The template cannot hold a test of more than 60 points, or one with half points.
export const fitsTemplate = (pkg) => !!pkg?.sheet?.exportable

// ---- styles: the extra sheets' styles are added after the template's own (their ids shift by the template's count) ----
const all = (xml, tag) => xml.match(new RegExp(`<${tag}(?: [^>]*?)?(?:/>|>[\\s\\S]*?</${tag}>)`, 'g')) || []
const block = (xml, tag) => (xml.match(new RegExp(`<${tag} count="\\d+">([\\s\\S]*?)</${tag}>`)) || [])[1] || ''
export function mergeStyles(base, extra) {
  const nBase = (t) => Number((base.match(new RegExp(`<${t} count="(\\d+)"`)) || [])[1] || 0)
  const off = { fonts: nBase('fonts'), fills: nBase('fills'), borders: nBase('borders'), xfs: nBase('cellXfs') }
  const fonts = all(block(extra, 'fonts'), 'font'), fills = all(block(extra, 'fills'), 'fill'), borders = all(block(extra, 'borders'), 'border')
  const xfs = all(block(extra, 'cellXfs'), 'xf').map((x) => x
    .replace(/fontId="(\d+)"/, (_, n) => `fontId="${Number(n) + off.fonts}"`)
    .replace(/fillId="(\d+)"/, (_, n) => `fillId="${Number(n) + off.fills}"`)
    .replace(/borderId="(\d+)"/, (_, n) => `borderId="${Number(n) + off.borders}"`))
  const grow = (xml, tag, items, count) => xml
    .replace(new RegExp(`<${tag} count="\\d+"`), `<${tag} count="${count + items.length}"`)
    .replace(`</${tag}>`, `${items.join('')}</${tag}>`)
  let out = base
  out = grow(out, 'fonts', fonts, off.fonts); out = grow(out, 'fills', fills, off.fills); out = grow(out, 'borders', borders, off.borders); out = grow(out, 'cellXfs', xfs, off.xfs)
  if (!/<numFmts /.test(out)) out = out.replace('<fonts ', '<numFmts count="1"><numFmt numFmtId="164" formatCode="General&quot;%&quot;"/></numFmts><fonts ')
  // a third colour for "Mastered" (the template colours only Not Mastered and Nearly Mastered)
  const dx = nBase('dxfs')
  out = grow(out, 'dxfs', ['<dxf><font><b val="0"/><i val="0"/><color rgb="FF00803C"/></font></dxf>'], dx)
  return { xml: out, xf: off.xfs, dxf: dx }
}

const levelLow = (range) => { const m = /^\s*(\d+)/.exec(range || ''); return m ? Number(m[1]) : null }

// Cells of the template sheet: Map ref -> value (see patchSheet).
export function templateEdits({ pkg, school, test, cls, head = '', group = 'all' }) {
  const { sheet } = pkg, st = sheet.stats
  const e = new Map()
  const h = headerLines(school || {})
  const place = (school?.division || '').trim()
  e.set('J6', (school?.region || '').toUpperCase())
  e.set('J7', place ? (/division/i.test(place) ? place : `Schools Division of ${place}`).toUpperCase() : '')
  e.set('J8', '')
  e.set('J9', (h.name || '').toUpperCase())
  e.set('J10', composeAddress(school || {}))
  const title = testName(test), hasTerm = new RegExp(`\\bterm\\s*${test.term}\\b`, 'i').test(title)
  e.set('J12', `${test.term && !hasTerm ? `Term ${test.term} ` : ''}${title}${group === 'ip' ? ' (IP)' : group === 'non' ? ' (Non-IP)' : ''}`) // the group in the title is what the Consolidator reads
  e.set('J14', (test.subject || '').toUpperCase())
  e.set('J16', cls ? classLabel(cls) : '')
  e.set('K19', st.highestPossible); e.set('K20', blank(st.highest) ? null : st.highest); e.set('K21', blank(st.lowest) ? null : st.lowest)
  e.set('K22', st.cases); e.set('K23', st.totalCorrect)
  // the ladder: row = 63 - score
  const byScore = new Map(sheet.ladder.map((r) => [r.score, r]))
  for (let score = TOP; score >= 0; score--) {
    const row = 63 - score, x = byScore.get(score)
    e.set(`C${row}`, x && x.f ? x.f : null)
    e.set(`E${row}`, x && !blank(x.e) ? x.e : null)
    e.set(`G${row}`, x && x.text ? TEXT[x.text] || x.text : null)
    if (row <= 62) { e.set(`D${row}`, V(x && x.f ? x.d : '')); e.set(`F${row}`, V(x && !blank(x.pct) ? x.pct / 100 : '')) }
  }
  e.set('C64', V(sheet.totals.f)); e.set('D64', V(sheet.totals.d)); e.set('E64', V(blank(sheet.totals.e) ? '' : sheet.totals.e)); e.set('B65', V(''))
  // computation (values, the template's formulas are dropped)
  e.set('K26', V(st.mean)); e.set('K29', V(st.sqrtMean)); e.set('K32', V(st.mps)); e.set('K35', V(st.aboveMean)); e.set('K38', V(st.tabulatedMean))
  const [b1, b2, b3] = sheet.bands
  e.set('J41', V(`F( ${b1.from} - ${b1.to} )/N x100`)); e.set('K41', V(b1.pct))
  e.set('J44', V(`F( ${b2.from} - ${b2.to} )/N x100`)); e.set('K44', V(b2.pct))
  e.set('J47', V(`F( ${b3.from} - ${b3.to} )/N x100`)); e.set('K47', V(b3.pct))
  // who signs
  e.set('J59', (school?.teacherName || '').toUpperCase()); e.set('J60', (school?.designation || 'Subject Teacher').toUpperCase()); e.set('J63', (head || '').toUpperCase())
  // mastery level for test results
  e.set('B69', (test.subject || '').toUpperCase())
  const hp = st.highestPossible
  sheet.levels.rows.forEach((x, i) => {
    const row = 71 + i, lo = levelLow(x.range)
    e.set(`E${row}`, lo === null || !hp ? '' : `${(Math.round((lo / hp) * 10000) / 100).toFixed(2)}%`)
    e.set(`F${row}`, x.range); e.set(`H${row}`, x.count); e.set(`I${row}`, x.pct / 100)
  })
  e.set('E78', ''); e.set('F78', '-'); e.set('H78', sheet.levels.count); e.set('I78', sheet.levels.pct / 100)
  return e
}

// The competency table starts on row 83 of the template (one row). More rows are added in the same look; the first column is the learning competency.
function competencyRows(xml, rows, conclusion, xf) {
  const wrapC = xf + 6 // box, wrapped (extra style 6)
  const ctr = 78, edits = new Map()
  const cells = (r) => ['B', 'C', 'D', 'E', 'F', 'G', 'H'].map((c) => `<c r="${c}${r}" s="${ctr}"/>`).join('') + ['I', 'J', 'K'].map((c) => `<c r="${c}${r}" s="${wrapC}"/>`).join('')
  const out = []
  const merges = []
  let r = 83
  for (const x of rows) {
    const text = `${x.code ? `${x.code} ` : ''}${x.name}`
    out.push(`<row r="${r}" ht="${Math.max(HEIGHT, Math.ceil(text.length / 70) * 16.5)}" customHeight="1">${cells(r)}</row>`)
    merges.push(`I${r}:K${r}`)
    edits.set(`I${r}`, text)
    ;[['B', x.placement], ['C', x.totalItems], ['D', x.totalScore], ['E', x.mean], ['F', blank(x.meanPct) ? '' : `${x.meanPct}%`], ['G', x.variance], ['H', x.sd]].forEach(([c, v]) => edits.set(`${c}${r}`, v))
    r++
  }
  if (conclusion) {
    r++
    out.push(`<row r="${r}" ht="${Math.max(HEIGHT, Math.ceil(conclusion.length / 120) * 16.5)}" customHeight="1">${['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].map((c) => `<c r="${c}${r}" s="${wrapC}"/>`).join('')}</row>`)
    merges.push(`B${r}:K${r}`); edits.set(`B${r}`, conclusion)
  }
  const none = !rows.length
  if (none) { out.unshift(`<row r="83" ht="${HEIGHT}" customHeight="1">${cells(83)}</row>`); merges.push('I83:K83') }
  return { rowsXml: out.join(''), merges, edits, last: Math.max(r, 83) }
}

// -> Uint8Array of the filled template with the extra sheets after it
// only = the names of the extra sheets to keep (the Builder has no learner names or answers, so it keeps just the two that need only the totals); all of them when empty
export async function packageFromTemplate(bytes, { pkg, school, test, cls, head = '', only = null, group = 'all' }) {
  const zip = openZip(bytes)
  const files = {}
  for (const name of zip.names) {
    if (name === 'xl/calcChain.xml' || name.endsWith('/') || name === 'docProps/thumbnail.emf') continue
    files[name] = await zip.bytes(name)
  }
  const dec = new TextDecoder()
  const text = (n) => dec.decode(files[n])
  const st = mergeStyles(text('xl/styles.xml'), STYLES)

  // 1 the template sheet
  let sx = text('xl/worksheets/sheet1.xml')
  const comp = competencyRows(sx, pkg.sheet.competencies.rows, pkg.sheet.competencies.conclusion, st.xf)
  sx = sx.replace(/<row r="8[3-9]"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g, '') // the one empty template row (and the blank after it) give way to the table
  sx = sx.replace('</sheetData>', `${comp.rowsXml}</sheetData>`)
  const mc = (sx.match(/<mergeCells count="(\d+)">/) || [])[1]
  sx = sx.replace(/<mergeCell ref="I83:K83"\/>/, '')
  sx = sx.replace(`<mergeCells count="${mc}">`, `<mergeCells count="${Number(mc) - 1 + comp.merges.length}">${comp.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}`)
  const edits = templateEdits({ pkg, school, test, cls, head, group })
  for (const [k, v] of comp.edits) edits.set(k, v)
  sx = patchSheet(sx, edits)
  // Mastered in green too, like the other two interpretations
  sx = sx.replace('</conditionalFormatting>', `<cfRule type="containsText" dxfId="${st.dxf}" priority="3" operator="containsText" text="Mastered"><formula>AND(NOT(ISERROR(SEARCH("Mastered",G3))),ISERROR(SEARCH("Not Mastered",G3)),ISERROR(SEARCH("Nearly Mastered",G3)))</formula></cfRule></conditionalFormatting>`)
  sx = sx.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:CF${comp.last}"/>`).replace(/ topLeftCell="[^"]*"/, '').replace(/<selection [^>]*\/>/, '<selection activeCell="A1" sqref="A1"/>')
  files['xl/worksheets/sheet1.xml'] = sx
  files['xl/styles.xml'] = st.xml

  // the school seal: the template's seal picture is replaced by the one from the School page (when there is one)
  const seal = pngBytes(school?.logo)
  const xh = '<?xml version="1.0" encoding="UTF-8"?>'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const pk = 'http://schemas.openxmlformats.org/package/2006/relationships'
  if (seal) {
    files['xl/media/seal.png'] = seal
    delete files['xl/media/image2.jpeg']
    files['xl/drawings/_rels/drawing1.xml.rels'] = text('xl/drawings/_rels/drawing1.xml.rels').replace('../media/image2.jpeg', '../media/seal.png')
  }

  // 2 the extra sheets
  const extra = packageGrids({ pkg, school, test, cls, head, tpl: true }).filter((s) => !['CORRECT RESPONSE'].includes(s.name) && (!only || only.includes(s.name)))
  let wb = text('xl/workbook.xml'), rels = text('xl/_rels/workbook.xml.rels'), ct = text('[Content_Types].xml')
  const sheetTags = [], relTags = [], ctTags = []
  extra.forEach((s, i) => {
    const n = i + 2
    files[`xl/worksheets/sheet${n}.xml`] = sheetXml(s, !!seal, st.xf)
    sheetTags.push(`<sheet name="${esc(s.name)}" sheetId="${n}" r:id="rIdX${n}"/>`)
    relTags.push(`<Relationship Id="rIdX${n}" Type="${rel}/worksheet" Target="worksheets/sheet${n}.xml"/>`)
    ctTags.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    if (seal) {
      files[`xl/worksheets/_rels/sheet${n}.xml.rels`] = `${xh}<Relationships xmlns="${pk}"><Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`
      files[`xl/drawings/_rels/drawing${n}.xml.rels`] = `${xh}<Relationships xmlns="${pk}"><Relationship Id="rId1" Type="${rel}/image" Target="../media/seal.png"/></Relationships>`
      files[`xl/drawings/drawing${n}.xml`] = `${xh}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${rel}"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>60000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>30000</xdr:rowOff></xdr:from><xdr:ext cx="640080" cy="640080"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="School seal"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="640080" cy="640080"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`
      ctTags.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`)
    }
  })
  wb = wb.replace('</sheets>', `${sheetTags.join('')}</sheets>`).replace(/<calcPr[^>]*\/>/, '<calcPr calcId="191029"/>')
    .replace(/<mc:AlternateContent[\s\S]*?<\/mc:AlternateContent>/, '') // the template author's folder path
  files['xl/workbook.xml'] = wb
  files['xl/_rels/workbook.xml.rels'] = rels.replace(/<Relationship [^>]*calcChain[^>]*\/>/, '').replace('</Relationships>', `${relTags.join('')}</Relationships>`)
  files['[Content_Types].xml'] = ct.replace(/<Override [^>]*(?:calcChain|thumbnail)[^>]*\/>/g, '').replace('</Types>', `${ctTags.join('')}</Types>`)
  const root = text('_rels/.rels')
  files['_rels/.rels'] = root.replace(/<Relationship [^>]*thumbnail[^>]*\/>/, '')
  return writeZip(files)
}
