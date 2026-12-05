// results S1: the Results package. Five contents of one test, worked out once and saved together as one Excel file (five sheets):
//   1 Students raw scores   2 Correct responses (TR ladder)   3 MPS (computation + mastery levels)   4 Item analysis   5 Competencies analysis
// Looks follow TR.xlsx (Book Antiqua 12, grey heading cells, cream level rows, red / blue / green interpretation).
// Numbers come from the existing libs: resultRows, trSheet, analyseItems, analyseCompetencies. Pure (no React); values are written, no formulas.
import { writeZip } from './zip.js'
import { resultRows } from './results.js'
import { trSheet } from './trSheet.js'
import { analyseItems, countsText } from './itemAnalysis.js'
import { analyseCompetencies } from './competency.js'
import { reliability } from './reliability.js'
import { headerLines } from './school.js'
import { classLabel } from './classes.js'
import { testName } from './tests.js'
import { testStem, fileOf } from './fileNames.js'
import { DEFAULT_PASS } from './mps.js'

export const PACKAGE_TABS = [
  { id: 'raw', label: 'Students raw scores', sheet: 'STUDENTS RAW SCORES' },
  { id: 'correct', label: 'Correct responses', sheet: 'CORRECT RESPONSE' },
  { id: 'mps', label: 'MPS', sheet: 'MPS' },
  { id: 'items', label: 'Item analysis', sheet: 'ITEM ANALYSIS' },
  { id: 'comps', label: 'Competencies analysis', sheet: 'COMPETENCIES ANALYSIS' },
]

// test, learners (of the test's class), records (scores of the test), pass = passing / mastery mark, grade = percent -> grade function or null.
export function buildPackage({ test, learners, records, pass = DEFAULT_PASS, grade = null }) {
  const res = resultRows({ test, learners, records, pass, grade })
  const sheet = trSheet({ test, learners, records })
  const items = analyseItems(test, records)
  const rel = reliability(test, records)
  const comps = analyseCompetencies({ tests: [test], recordsByTest: new Map([[test.id, records]]), learners, mastery: pass })
  return { res, sheet, items, rel, comps, pass }
}

// ---- cells ----
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const colName = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)))
export const blank = (x) => x === null || x === undefined
// style ids (see STYLES)
export const S = { plain: 0, bold: 1, box: 2, head: 3, mid: 4, band: 5, wrap: 6, lvl: 7, lvlMid: 8, title: 9, red: 10, blue: 11, green: 12, pct: 13, lvlPct: 14, centerBold: 15, center: 16, titleMid: 17 }
const INTERP = { 'NOT MASTERED': S.red, 'NEARLY MASTERED': S.blue, MASTERED: S.green }

export function grid() {
  const rows = [], merges = [], heights = {}
  const put = (r, c, v, s = S.plain) => { (rows[r] ||= [])[c] = { v, s } }
  const merge = (r, c, cs, s) => { for (let j = 1; j < cs; j++) put(r, c + j, '', s); if (cs > 1) merges.push(`${colName(c)}${r + 1}:${colName(c + cs - 1)}${r + 1}`) }
  const text = (r, c, cs, v, s) => { put(r, c, v, s); merge(r, c, cs, s) }
  // height for a wrapped merged cell: about `perLine` characters fit on a line
  const fit = (r, len, perLine) => { heights[r] = Math.max(18, Math.ceil(len / perLine) * 17) }
  return { rows, merges, heights, put, merge, text, fit }
}

// Letterhead + title lines across `W` columns. Returns the next free row.
export function top(g, W, school, title, test, cls) {
  const h = headerLines(school || {})
  let r = 0
  if (h.name) g.text(r++, 0, W, h.name.toUpperCase(), S.centerBold)
  if (h.place) g.text(r++, 0, W, h.place, S.center)
  if (h.address) g.text(r++, 0, W, h.address, S.center)
  r++
  g.text(r++, 0, W, title, S.titleMid)
  g.text(r++, 0, W, testName(test), S.centerBold)
  g.text(r++, 0, W, [test.subject, cls && classLabel(cls), test.term && `Term ${test.term}`, test.schoolYear && `S.Y. ${test.schoolYear}`].filter(Boolean).join(' · '), S.center)
  return r + 1
}
function signatories(g, r, c, school, head) {
  g.put(r++, c, 'Prepared by:'); g.put(r++, c, (school?.teacherName || '').toUpperCase(), S.bold); g.put(r++, c, school?.designation || 'Subject Teacher')
  r++
  g.put(r++, c, 'Noted:'); g.put(r++, c, (head || '').toUpperCase(), S.bold); g.put(r++, c, 'School Head')
  return r
}

// ---- the five sheets (pure: [{ name, g, widths, landscape }]) ----
// tpl = true: the TR template already holds the ladder, computation, mastery levels and competency table, so those parts are left out here.
export function packageGrids({ pkg, school, test, cls, head = '', tpl = false }) {
  const { res, sheet, items, rel, comps, pass } = pkg
  const out = []

  // 1 Students raw scores
  {
    const g = grid(), hg = res.hasGrade
    const heads = ['No.', 'Learner', 'LRN', 'Sex', 'Score', 'Total', 'Percent', ...(hg ? ['Grade'] : []), 'Level', 'Remark']
    const W = heads.length
    let r = top(g, W, school, 'STUDENTS RAW SCORES', test, cls)
    heads.forEach((t, c) => g.put(r, c, t, S.head)); r++
    res.rows.forEach((x, i) => {
      let c = 0
      g.put(r, c++, i + 1, S.mid); g.put(r, c++, x.name, S.box); g.put(r, c++, x.learner.lrn || '', S.mid); g.put(r, c++, x.learner.sex || '', S.mid)
      g.put(r, c++, blank(x.score) ? '' : x.score, S.mid); g.put(r, c++, blank(x.score) ? '' : x.total, S.mid); g.put(r, c++, blank(x.pct) ? '' : x.pct, S.pct)
      if (hg) g.put(r, c++, blank(x.grade) ? '' : x.grade, S.mid)
      g.put(r, c++, x.level, S.box); g.put(r, c++, x.remark, x.remark === 'Passed' ? S.green : x.remark === 'Below passing' ? S.red : S.mid)
      r++
    })
    r++
    const kv = (a, b) => { g.put(r, 1, a, S.box); g.put(r, 2, b, S.mid); r++ }
    kv('Learners with a score', res.scored.length); kv('Absent or excused', res.counts.absent + res.counts.excused); kv('No score yet', res.counts.none)
    kv('Passing mark', `${pass}%`)
    r++; signatories(g, r, 1, school, head)
    out.push({ name: PACKAGE_TABS[0].sheet, g, widths: [6, 34, 16, 6, 9, 9, 10, ...(hg ? [9] : []), 30, 16], landscape: false })
  }

  // 2 Correct responses: the TR ladder, facts, legend, signatories
  {
    const g = grid(), st = sheet.stats
    let r = top(g, 9, school, 'CORRECT RESPONSE', test, cls)
    const H = r
    ;['Highest Possible Score', 'Frequency Distribution', 'Score (Frequency)', 'No. of Correct Response', '% Mastery', 'Interpretation'].forEach((t, c) => g.put(H, c, t, S.head))
    g.heights[H] = 48
    sheet.ladder.forEach((x, i) => {
      const row = H + 1 + i
      g.put(row, 0, x.score, S.mid); g.put(row, 1, x.f || '', S.mid); g.put(row, 2, x.f ? x.d : '', S.mid)
      g.put(row, 3, blank(x.e) ? '' : x.e, S.mid); g.put(row, 4, blank(x.pct) ? '' : x.pct, S.pct); g.put(row, 5, x.text, INTERP[x.text] || S.mid)
    })
    const tot = H + 1 + sheet.ladder.length
    g.put(tot, 0, 'TOTAL', S.band); g.put(tot, 1, sheet.totals.f, S.mid); g.put(tot, 2, sheet.totals.d, S.mid)
    g.put(tot, 3, blank(sheet.totals.e) ? '' : sheet.totals.e, S.mid); g.put(tot, 4, '', S.mid); g.put(tot, 5, '', S.mid)
    let q = H
    const kv = (a, b) => { g.put(q, 7, a, S.box); g.put(q, 8, blank(b) ? '' : b, S.mid); q++ }
    kv('Highest Possible Score', st.highestPossible); kv('Highest Score Obtained', st.highest); kv('Lowest Score Obtained', st.lowest)
    kv('Total Cases', st.cases); kv('Total No. of Correct Responses', st.totalCorrect)
    q++; g.put(q, 7, 'LEGEND', S.band); g.put(q, 8, '', S.band); q++
    g.put(q, 7, '0% - 49%', S.box); g.put(q++, 8, 'Not Mastered', S.red)
    g.put(q, 7, '50% - 74%', S.box); g.put(q++, 8, 'Nearly Mastered', S.blue)
    g.put(q, 7, '75% - 100%', S.box); g.put(q++, 8, 'Mastered', S.green)
    q++; signatories(g, q, 7, school, head)
    let n = tot + 2
    if (sheet.balanced === false) g.put(n++, 0, 'Total Score (Frequency) must be equal to Total No. of Correct Response.', S.bold)
    for (const note of sheet.notes) g.put(n++, 0, note)
    out.push({ name: PACKAGE_TABS[1].sheet, g, widths: [14, 14, 14, 16, 12, 22, 3, 42, 20], landscape: false })
  }

  // 3 MPS: computation, then mastery level for test results
  {
    const g = grid(), st = sheet.stats, s = res.summary
    let r = top(g, 4, school, tpl ? 'PASSING AND SCORE SPREAD' : 'MEAN PERCENTAGE SCORE (MPS)', test, cls)
    const kv = (a, b, sty = S.mid) => { g.put(r, 0, a, S.box); g.put(r, 1, blank(b) ? '' : b, sty); r++ }
    if (!tpl) {
    g.put(r, 0, 'COMPUTATION', S.band); g.put(r, 1, '', S.band); r++
    kv('Mean (Score x F / N)', st.mean); kv('Standard Deviation (square root of the mean)', st.sqrtMean)
    kv('Mean Percentage Score', st.mps, S.pct); kv('Level of the MPS', st.level)
    kv('Learners above the mean', st.aboveMean, S.pct); kv('Tabulated Mean (MPS / 2 + 50)', st.tabulatedMean)
    for (const b of sheet.bands) kv(`${b.label} (score ${b.from} - ${b.to})`, b.pct, S.pct)
    r++
    }
    g.put(r, 0, 'PASSING', S.band); g.put(r, 1, '', S.band); r++
    kv('Passing mark', pass, S.pct); kv('Learners at or above', s.passCount); kv('Passing rate', s.passRate, S.pct)
    kv('Median', s.median, S.pct); kv('Highest %', s.high, S.pct); kv('Lowest %', s.low, S.pct)
    r++
    if (!tpl) {
    g.put(r++, 0, 'MASTERY LEVEL FOR TEST RESULTS', S.bold)
    ;['Description', "Range of Learner's Score", 'No.', '%'].forEach((t, c) => g.put(r, c, t, S.head)); r++
    for (const x of sheet.levels.rows) { g.put(r, 0, x.label, S.lvl); g.put(r, 1, x.range, S.lvlMid); g.put(r, 2, x.count, S.lvlMid); g.put(r, 3, x.pct, S.lvlPct); r++ }
    g.put(r, 0, 'TOTAL', S.band); g.put(r, 1, '-', S.mid); g.put(r, 2, sheet.levels.count, S.mid); g.put(r, 3, sheet.levels.pct, S.pct); r++
    r++
    }
    g.put(r++, 0, 'Score spread (percent of the paper)', S.bold)
    g.put(r, 0, 'Range', S.head); g.put(r, 1, 'Learners', S.head); r++
    for (const b of s.bins) { g.put(r, 0, `${b.from} - ${b.to}%`, S.box); g.put(r, 1, b.count, S.mid); r++ }
    r++; signatories(g, r, 0, school, head)
    out.push({ name: tpl ? 'PASSING AND SCORE SPREAD' : PACKAGE_TABS[2].sheet, g, widths: [48, 26, 10, 12], landscape: false })
  }

  // 4 Item analysis
  {
    const g = grid()
    let r = top(g, 9, school, 'ITEM ANALYSIS', test, cls)
    const sum = items.enough ? `${items.papers} checked papers · upper and lower groups of ${items.k} · ${items.summary.keep} keep, ${items.summary.revise} revise, ${items.summary.discard} discard` : `${items.papers} checked papers · discrimination and verdicts need at least 6`
    g.text(r++, 0, 9, sum, S.plain)
    if (rel && rel.value !== null) g.text(r++, 0, 9, `KR-20 reliability ${rel.value.toFixed(2)} (${rel.label}) · mean ${rel.mean} of ${rel.items} items · SD ${rel.sd}`, S.plain)
    r++
    ;['Item', 'Key', 'Difficulty (p)', 'Level', 'Discrimination (D)', 'Level', 'Choices (* = key)', 'Verdict', 'Notes'].forEach((t, c) => g.put(r, c, t, S.head)); g.heights[r] = 34; r++
    if (!items.papers) g.text(r++, 0, 9, 'No checked papers are saved for this test yet. Typed scores have no answers, so they are not used here.', S.plain)
    for (const it of items.items) {
      g.put(r, 0, it.n, S.mid); g.put(r, 1, it.key || '', S.mid); g.put(r, 2, blank(it.p) ? '' : it.p, S.mid); g.put(r, 3, it.pLabel || '', S.mid)
      g.put(r, 4, blank(it.D) ? '' : it.D, S.mid); g.put(r, 5, it.DLabel || '', S.mid); g.put(r, 6, countsText(it), S.mid)
      g.put(r, 7, it.verdict, it.verdict === 'Keep' ? S.green : it.verdict === 'Discard' ? S.red : it.verdict === 'Revise' ? S.blue : S.mid); g.put(r, 8, it.notes.join(' '), S.wrap)
      r++
    }
    r++
    g.text(r, 0, 9, 'Difficulty = share of learners who got the item right. Discrimination = right in the top 27% minus right in the bottom 27%, divided by the group size. Keep: D 0.30 or more and p 0.20 to 0.90. Revise: D 0.20 to 0.29, a very easy or very difficult item, or a choice nobody picked. Discard: D below 0.20.', S.wrap); g.fit(r, 330, 150)
    out.push({ name: PACKAGE_TABS[3].sheet, g, widths: [7, 7, 14, 15, 18, 12, 34, 11, 60], landscape: true })
  }

  // 5 Competencies analysis: TR table (placement, items, score, mean, MPS, variance, SD), conclusion, then least mastered and who needs help
  {
    const g = grid(), cp = sheet.competencies
    let r = top(g, 8, school, tpl ? 'COMPETENCY FOLLOW-UP' : 'COMPETENCY PERFORMANCE ANALYSIS', test, cls)
    if (!tpl) {
    ;['Item Placement', 'Total Test Items', 'Total Score', 'Mean', 'Mean Percentage Score', 'Variance', 'Standard Deviation', 'Learning Competencies'].forEach((t, c) => g.put(r, c, t, S.head)); g.heights[r] = 34; r++
    for (const x of cp.rows) {
      g.put(r, 0, x.placement, S.wrap); g.put(r, 1, x.totalItems, S.mid); g.put(r, 2, x.totalScore, S.mid); g.put(r, 3, x.mean, S.mid)
      g.put(r, 4, x.meanPct, S.pct); g.put(r, 5, x.variance, S.mid); g.put(r, 6, x.sd, S.mid); g.put(r, 7, `${x.code ? `${x.code} ` : ''}${x.name}`, S.wrap)
      r++
    }
    if (!cp.rows.length) g.text(r++, 0, 8, 'Set the competencies and their item numbers on the Test page, and check the papers, to fill this table.', S.plain)
    r++
    g.text(r, 0, 8, cp.conclusion || '', S.wrap); g.fit(r, (cp.conclusion || '').length, 150); r += 2
    }

    g.put(r++, 0, `LEAST MASTERED FIRST (mastery mark ${pass}%)`, S.bold)
    ;['Code', 'Items', 'Learners', '% correct', 'Below mastery', 'Status', '', 'Competency'].forEach((t, c) => { if (c !== 6) g.put(r, c, t, S.head) }); g.merge(r, 5, 2, S.head); r++
    for (const x of comps.rows) {
      g.put(r, 0, x.code, S.mid); g.put(r, 1, x.items, S.mid); g.put(r, 2, x.learners, S.mid); g.put(r, 3, x.pct, S.pct); g.put(r, 4, x.below.length, S.mid)
      g.put(r, 5, x.mastered ? 'Mastered' : x.first ? 'Reteach first' : 'Reteach', x.mastered ? S.green : x.first ? S.red : S.blue); g.merge(r, 5, 2, x.mastered ? S.green : x.first ? S.red : S.blue)
      g.put(r, 7, x.name, S.wrap); r++
    }
    if (!comps.rows.length) g.text(r++, 0, 8, 'No competencies with checked papers yet.', S.plain)
    r++
    g.put(r++, 0, 'INTERVENTION LIST', S.bold)
    if (comps.intervention.length) {
      g.text(r, 0, 3, 'Learner', S.head); g.put(r, 3, 'Below mastery in', S.head); g.text(r, 4, 4, 'Competencies (lowest first)', S.head); r++
      for (const e of comps.intervention) {
        const list = e.list.map((c) => `${c.name} ${c.pct}%`).join('; ')
        g.text(r, 0, 3, e.name, S.box); g.put(r, 3, e.count, S.mid); g.text(r, 4, 4, list, S.wrap); g.fit(r, list.length, 100); r++
      }
    } else g.text(r++, 0, 8, comps.rows.length ? 'No learner is below the mastery mark in any competency.' : 'Nothing to list yet.', S.plain)
    r++; signatories(g, r, 0, school, head)
    out.push({ name: tpl ? 'COMPETENCY FOLLOW-UP' : PACKAGE_TABS[4].sheet, g, widths: [24, 12, 12, 11, 15, 14, 14, 62], landscape: true })
  }
  return out
}

// ---- the workbook ----
const side = (n) => `<${n} style="thin"><color auto="1"/></${n}>`
const font = (b, sz, color, i) => `<font>${b ? '<b/>' : ''}${i ? '<i/>' : ''}<sz val="${sz}"/>${color ? `<color rgb="${color}"/>` : ''}<name val="Book Antiqua"/></font>`
const xf = (font_, fill, border, align = '', fmt = 0) => `<xf numFmtId="${fmt}" fontId="${font_}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1"${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}${fmt ? ' applyNumberFormat="1"' : ''}${align ? ` applyAlignment="1">${align}</xf>` : '/>'}`
const C = '<alignment horizontal="center" vertical="center" wrapText="1"/>'
const L = '<alignment horizontal="left" vertical="center"/>'
const TL = '<alignment vertical="top" wrapText="1"/>'
export const STYLES = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="General&quot;%&quot;"/></numFmts><fonts count="7">${font(0, 12)}${font(1, 12)}${font(1, 16)}${font(1, 12, 'FFC00000')}${font(1, 12, 'FF00B0F0')}${font(1, 12, 'FF00B050')}${font(0, 10)}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="18">${[
  xf(0, 0, 0), xf(1, 0, 0), xf(0, 0, 1, L), xf(1, 2, 1, C), xf(0, 0, 1, C), xf(1, 2, 1, L), xf(0, 0, 1, TL), xf(0, 3, 1, L), xf(0, 3, 1, C), xf(2, 0, 0),
  xf(3, 0, 1, C), xf(4, 0, 1, C), xf(5, 0, 1, C), xf(0, 0, 1, C, 164), xf(0, 3, 1, C, 164), xf(1, 0, 0, C), xf(0, 0, 0, C), xf(2, 0, 0, C),
].join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

export function sheetXml({ g, widths, landscape }, drawing, off = 0) {
  const data = Array.from(g.rows, (row, i) => `<row r="${i + 1}"${g.heights[i] ? ` ht="${g.heights[i]}" customHeight="1"` : ''}>${Array.from(row || [], (x, c) => {
    if (!x) return ''
    const ref = `${colName(c)}${i + 1}`
    if (typeof x.v === 'number' && Number.isFinite(x.v)) return `<c r="${ref}" s="${x.s + off}"><v>${x.v}</v></c>`
    if (x.v === '' || blank(x.v)) return x.s || off ? `<c r="${ref}" s="${x.s + off}"/>` : ''
    return `<c r="${ref}" s="${x.s + off}" t="inlineStr"><is><t xml:space="preserve">${esc(x.v)}</t></is></c>`
  }).join('')}</row>`).join('')
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>${cols}</cols><sheetData>${data}</sheetData>${g.merges.length ? `<mergeCells count="${g.merges.length}">${g.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0" footer="0"/><pageSetup paperSize="9" orientation="${landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${drawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>`
}

export const pngBytes = (dataUrl) => {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '')
  if (!m) return null
  const bin = atob(m[1]), out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// -> Uint8Array of the .xlsx with the five sheets. The school seal (PNG logo from the School page) sits top left of every sheet.
export function packageWorkbook({ pkg, school, test, cls, head = '' }) {
  const sheets = packageGrids({ pkg, school, test, cls, head })
  const seal = pngBytes(school?.logo)
  const xh = '<?xml version="1.0" encoding="UTF-8"?>'
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const pk = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const files = {
    '[Content_Types].xml': `${xh}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${seal ? '<Default Extension="png" ContentType="image/png"/>' : ''}<Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>${seal ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : ''}`).join('')}<Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    '_rels/.rels': `${xh}<Relationships xmlns="${pk}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${xh}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${xh}<Relationships xmlns="${pk}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
  }
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s, !!seal)
    if (!seal) return
    files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = `${xh}<Relationships xmlns="${pk}"><Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing${i + 1}.xml"/></Relationships>`
    files[`xl/drawings/_rels/drawing${i + 1}.xml.rels`] = `${xh}<Relationships xmlns="${pk}"><Relationship Id="rId1" Type="${rel}/image" Target="../media/seal.png"/></Relationships>`
    files[`xl/drawings/drawing${i + 1}.xml`] = `${xh}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${rel}"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>60000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>30000</xdr:rowOff></xdr:from><xdr:ext cx="640080" cy="640080"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="School seal"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="640080" cy="640080"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`
  })
  if (seal) files['xl/media/seal.png'] = seal
  return writeZip(files)
}

export const packageFileName = (test, cls, year) => fileOf(testStem(test, cls, year), 'Results package', 'xlsx')
