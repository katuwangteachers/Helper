// Consolidator s2: the reader of the teachers' test-result templates, and the store that keeps them in the school year.
// The workbooks are built here (the real files are the teachers' own and are not in the repo).
import test from 'node:test'
import assert from 'node:assert/strict'
import { writeZip } from '../lib/zip.js'
import { readConsolidateFile, cleanSection, readPeriod, ipOf, gradeOf, ConsolidateReadError, MAX_FILE_BYTES } from '../lib/consolidateRead.js'
import { chunkReports, fitReport, keysUsed, listFiles, saveFile, loadReports, removeFile, CHUNK_CHARS, MAX_KEYS, MAX_FILES } from '../lib/consolidateStore.js'
import { setYear } from '../db/db.js'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const colName = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s }
// cells: { 'K12': 'text' | 12 | { f: 'formula without value' } }
const sheetXml = (cells) => {
  const rows = {}
  for (const [ref, v] of Object.entries(cells)) { const r = +/\d+/.exec(ref)[0]; (rows[r] ||= []).push([ref, v]) }
  const colIdx = (ref) => [...ref.replace(/\d/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
  const body = Object.keys(rows).map(Number).sort((a, b) => a - b).map((r) => `<row r="${r}">${rows[r].sort((a, b) => colIdx(a[0]) - colIdx(b[0])).map(([ref, v]) => (typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : v && v.err ? `<c r="${ref}" t="e"><v>${v.err}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('')}</row>`).join('')
  return `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`
}
const book = (sheets, extra = {}) => writeZip({
  '[Content_Types].xml': '<Types/>',
  'xl/workbook.xml': `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships>${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.cells)])), ...extra,
}).buffer

// "MPS sheet": labels in K, values in L; the title block K12..K18; the competencies under a "LC #" row. A decoy "Highest Possible Score" heading sits in column C.
const mpsCells = ({ quarter = 'SECOND QUARTER TEST RESULT ', subject = 'AP', section = '10 - NARRA', hps = 50, hso = 45, lso = 23, n = 12, tot = 425, cachedMps = 70.83, lcs = [['LC #1', 'Explain the factors.', 10, 97], ['LC #2', 'Analyze violence.', 10, 82]], by = 'ARCHIE C. PEÑARANDA' } = {}) => {
  const c = { C2: 'Highest Possible Score', K12: quarter, K13: 'in', K14: subject, K16: section, K17: 'Year - Section', K19: 'Highest Possible Score', L19: hps, K20: 'Highest Score Obtained', K21: 'Lowest Score Obtained', K22: 'Total Cases', K23: 'Total No. of Correct Responses', K32: 'Mean/No. of items x100', K58: '  Prepared by:', K59: by, K60: 'TEACHER I', B69: 'LC #', C69: 'LEARNING COMPETENCIES', F69: 'Total Test Items', G69: 'Total Score', H69: 'MPS' }
  if (hso !== null) c.L20 = hso; else c.L20 = { err: '#NAME?' }
  if (lso !== null) c.L21 = lso
  if (n !== null) c.L22 = n
  if (tot !== null) c.L23 = tot
  if (cachedMps !== null) c.L32 = cachedMps
  lcs.forEach(([no, text, items, score], i) => { const r = 70 + i; c[`B${r}`] = no; c[`C${r}`] = text; c[`F${r}`] = items; c[`G${r}`] = score })
  c[`B${70 + lcs.length}`] = '***Nothing Follows***'
  return c
}
// "Term exam sheet": labels in J, values in K, the seven mastery bands, competencies under "Item Placement"
const termCells = ({ header = 'Second Term Term Examination (Non-IP)', subject = 'SCIENCE', section = '8-kamagong', hps = 50, n = 21, tot = 781, bands = [0, 3, 13, 5, 0, 0, 0] } = {}) => {
  const c = { B3: 60, J12: header, J13: 'in', J14: subject, J16: section, J17: 'Year - Section', J19: 'Highest Possible Score', K19: hps, J22: 'Total Cases', J23: 'Total No. of Correct Responses', J58: '       Prepared by:', J59: 'ARGEANETTE REYES', J60: 'SUBJECT TEACHER', B68: 'MASTERY LEVEL FOR TEST RESULTS', F70: "Range of Learner's Score", H70: 'No. ', B82: 'Item Placement', C82: 'Total Test Items', D82: 'Total Score', I82: 'Learning Competencies' }
  if (n !== null) c.K22 = n
  if (tot !== null) c.K23 = tot
  c.H69 = 'CASES'
  ;['Mastered', 'Closely Approaching   Mastery', 'Moving Towards Mastery', 'Average Mastery', 'Low Mastery', 'Very Low Mastery', 'Absolutely No Mastery'].forEach((d, i) => { c[`B${71 + i}`] = d; c[`H${71 + i}`] = bands[i] })
  c.B83 = '1-5'; c.C83 = 5; c.D83 = 60; c.I83 = 'Identify exothermic reactions'
  return c
}

test('names: section, grade, period and IP are read the same way from every copy', () => {
  assert.equal(cleanSection('9-mulawin'), '9 - MULAWIN'); assert.equal(cleanSection(' 10  -  narra '), '10 - NARRA'); assert.equal(cleanSection('7 - COMBINED'), '7 - COMBINED')
  assert.equal(gradeOf('10 - NARRA'), '10'); assert.equal(gradeOf('KALANTAS'), '')
  assert.deepEqual(readPeriod('SECOND QUARTER TEST RESULT '), { n: '2', word: 'Quarter', text: 'SECOND QUARTER TEST RESULT' })
  assert.equal(readPeriod('First Term Term Examination (IP)').word, 'Term'); assert.equal(readPeriod('First Term Term Examination (IP)').n, '1')
  assert.equal(readPeriod('DIAGNOTIC  TEST RESULT ').n, 'D'); assert.equal(readPeriod('').n, '')
  assert.equal(ipOf('NON-IP ARALING PANLIPUNAN_SEC'), 'Non-IP'); assert.equal(ipOf('8 - MOLAVE_IP'), 'IP'); assert.equal(ipOf('Term Exam (IP)ACACIA'), 'IP')
  assert.equal(ipOf('Term Exam(Non-IP)MULAWIN'), 'Non-IP'); assert.equal(ipOf('8 - KAMAGONG_Mat', 'MATHEMATICS'), ''); assert.equal(ipOf('SCIENCE TIP SHEET'), '')
})

test('MPS sheet: header, figures and competencies are read by their labels', async () => {
  const { reports, skipped, ignored } = await readConsolidateFile(book([{ name: '10 - NARRA_AP', cells: mpsCells() }, { name: 'REF (DO NOT DELETE)', cells: { B1: 'x', B11: 'FILIPINO', C11: 60 } }]), 'ap10.xlsm')
  assert.equal(reports.length, 1); assert.equal(ignored, 1); assert.deepEqual(skipped, [])
  const r = reports[0]
  assert.deepEqual([r.sec, r.subj, r.ip, r.per.n, r.per.w, r.by, r.role, r.fam], ['10 - NARRA', 'AP', '', '2', 'Quarter', 'ARCHIE C. PEÑARANDA', 'TEACHER I', 'mps'])
  assert.deepEqual([r.hps, r.hso, r.lso, r.n, r.tot], [50, 45, 23, 12, 425])
  assert.equal(r.mean, 35.42); assert.equal(r.mps, 70.83); assert.equal(r.warn, undefined)
  assert.deepEqual(r.lcs.map((x) => [x.no, x.i, x.s, x.p]), [['LC #1', 10, 97, 80.83], ['LC #2', 10, 82, 68.33]]) // 97 / (10 x 12 learners)
})

test('a template that never recalculated still gives right figures (#NAME?, no cached mean or MPS)', async () => {
  const { reports } = await readConsolidateFile(book([{ name: '8 - KAMAGONG_Mat', cells: mpsCells({ section: '8 - KAMAGONG', subject: 'Mathematics', hso: null, lso: null, n: 25, tot: 552, cachedMps: null, lcs: [['LC #1', 'Cones', 6, 73]] }) }]), 'math.xlsm')
  const r = reports[0]
  assert.equal(r.hso, null); assert.equal(r.lso, null); assert.equal(r.mean, 22.08); assert.equal(r.mps, 44.16); assert.equal(r.subj, 'MATHEMATICS')
  assert.equal(r.lcs[0].p, 48.67)
})

test('a wrong MPS inside the file is noticed, not copied', async () => {
  const { reports } = await readConsolidateFile(book([{ name: 'S', cells: mpsCells({ cachedMps: 90 }) }]), 'x.xlsx')
  assert.equal(reports[0].mps, 70.83); assert.match(reports[0].warn, /differs/)
})

test('IP and Non-IP come from the subject line or the sheet name', async () => {
  const { reports } = await readConsolidateFile(book([
    { name: 'NON-IP ARALING PANLIPUNAN_SEC', cells: mpsCells({ subject: 'NON-IP ARALING PANLIPUNAN', section: '7 - ACACIA' }) },
    { name: 'IP ARALING PANLIPUNAN_SEC', cells: mpsCells({ subject: 'IP ARALING PANLIPUNAN', section: '7 - ACACIA' }) }]), 'ap7.xlsm')
  assert.deepEqual(reports.map((r) => [r.ip, r.subj]), [['Non-IP', 'ARALING PANLIPUNAN'], ['IP', 'ARALING PANLIPUNAN']])
})

test('Term exam sheet: labels in column J, section tidied, the seven mastery bands read', async () => {
  const { reports } = await readConsolidateFile(book([{ name: 'Term Examination (Non-IP)', cells: termCells() }]), 'sci.xlsx')
  const r = reports[0]
  assert.deepEqual([r.sec, r.subj, r.ip, r.per.n, r.per.w, r.fam, r.by], ['8 - KAMAGONG', 'SCIENCE', 'Non-IP', '2', 'Term', 'term', 'ARGEANETTE REYES'])
  assert.deepEqual([r.hps, r.n, r.tot, r.mean, r.mps], [50, 21, 781, 37.19, 74.38]); assert.deepEqual(r.bands, [0, 3, 13, 5, 0, 0, 0])
  assert.deepEqual(r.lcs.map((x) => [x.no, x.i, x.s, x.t]), [['1-5', 5, 60, 'Identify exothermic reactions']])
})

test('blank templates are left out and counted; a sheet without a section in its header takes it from the sheet name', async () => {
  const blank = termCells({ n: 0, tot: 0 }); delete blank.K22; delete blank.K23
  const r = await readConsolidateFile(book([{ name: 'Term Exam (IP)LAWAAN', cells: blank }, { name: 'Term Exam (IP)X', cells: termCells({ section: '' }) }, { name: 'Term Exam (IP)OK', cells: termCells() }]), 'c.xlsx')
  assert.equal(r.reports.length, 2); assert.deepEqual(r.skipped.map((s) => s.why), ['empty'])
  assert.equal(r.reports[0].sec, 'X') // from "Term Exam (IP)X"; no grade in the sheet, so none is guessed
})

test('sectionFromSheetName: the section a sheet name points to, never the subject', async () => {
  const { sectionFromSheetName: f } = await import('../lib/consolidateRead.js')
  assert.equal(f('Term Exam (IP)APITONG)', 'Science'), 'APITONG')
  assert.equal(f('Term Examination (Non-IP)NARRA', 'Science'), 'NARRA')
  assert.equal(f('8 - KAMAGONG_Mat', 'Mathematics'), '8 - KAMAGONG')
  assert.equal(f('NON-IP MATHEMATICS _SEC', 'Mathematics'), '')
  assert.equal(f('NON-IP ARALING PANLIPUNAN_SEC', 'ARALING PANLIPUNAN'), '')
  assert.equal(f('Term Examination (IP)', 'Science'), '')
})

test('Term 1 and Quarter 1 are one period; the word is chosen for the label', async () => {
  const { periodKey, periodLabel } = await import('../lib/consolidate.js')
  assert.equal(periodKey({ n: '1', w: 'Term' }), periodKey({ n: '1', w: 'Quarter' }))
  assert.equal(periodLabel({ n: '1', w: 'Term' }, 'Quarter'), 'Quarter 1'); assert.equal(periodLabel({ n: '1', w: 'Quarter' }, 'Term'), 'Term 1')
})

test('files that cannot be read say why: .xlsb, old .xls, not Excel, too big', async () => {
  const code = async (buf, name) => { try { await readConsolidateFile(buf, name); return 'none' } catch (e) { assert.ok(e instanceof ConsolidateReadError); return e.code } }
  assert.equal(await code(new Uint8Array(10), 'a.xlsb'), 'XLSB'); assert.equal(await code(new Uint8Array(10), 'a.xls'), 'OLD')
  assert.equal(await code(book([{ name: 'S', cells: { A1: 1 } }], { 'xl/workbook.bin': 'x' }), 'renamed.xlsx'), 'XLSB')
  assert.equal(await code(new TextEncoder().encode('hello world, not a zip'), 'a.xlsx'), 'OLD')
  assert.equal(await code(writeZip({ 'word/document.xml': '<w/>' }).buffer, 'a.docx'), 'NOT_XLSX')
  assert.equal(await code({ byteLength: MAX_FILE_BYTES + 1 }, 'big.xlsx'), 'BIG')
})

// ---- the store
const rep = (i, lcs = 3, text = 'x'.repeat(150)) => ({ sec: `7 - S${i}`, subj: 'MATH', ip: '', per: { n: '2', w: 'Quarter', x: 'SECOND QUARTER TEST RESULT' }, by: 'T', role: '', sheet: 'S', fam: 'mps', hps: 50, hso: 40, lso: 10, n: 30, tot: 900, mean: 30, mps: 60, lcs: Array.from({ length: lcs }, (_, k) => ({ no: `LC #${k + 1}`, t: text, i: 5, s: 100, p: 66.67 })) })

test('chunks stay under the size the server keeps, and nothing is lost', () => {
  const reports = Array.from({ length: 12 }, (_, i) => rep(i, 25))
  const chunks = chunkReports(reports)
  assert.ok(chunks.length > 1)
  for (const c of chunks) assert.ok(JSON.stringify(c).length <= CHUNK_CHARS, 'a chunk fits')
  assert.deepEqual(chunks.flat().map((r) => r.sec), reports.map((r) => r.sec))
  assert.equal(chunkReports([]).length, 0)
})
test('one very big report is shortened: competency texts first, then dropped', () => {
  const big = rep(1, 30, 'y'.repeat(400))
  const f = fitReport(big)
  assert.ok(JSON.stringify(f).length <= CHUNK_CHARS); assert.equal(f.lcs.length, 30); assert.ok(f.lcs[0].t.length <= 150)
  const huge = fitReport(rep(1, 30, 'y'.repeat(400)), 2500)
  assert.ok(JSON.stringify(huge).length <= 2500)
})
test('the settings used are counted against the room of the year', () => {
  assert.equal(keysUsed([]), 1); assert.equal(keysUsed([{ chunks: 2 }, { chunks: 1 }]), 1 + 3 + 2)
  assert.ok(MAX_KEYS <= 150 && MAX_FILES >= 10)
})

function server(db, calls = []) {
  const old = globalThis.fetch
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method || 'GET'; calls.push(`${method} ${url}`)
    let status = 200, body = {}
    if (url === '/api/years') body = { currentId: 3, years: [{ id: 3, label: '2026-2027', readOnly: false }] }
    else if (url === '/api/years/3/pref') body = Object.fromEntries(db)
    else { const m = /^\/api\/years\/3\/pref\/([^/]+)$/.exec(url); if (m && method === 'PUT') { const v = JSON.parse(options.body).value; assert.ok(JSON.stringify(v).length <= 10000, 'under the server limit'); db.set(m[1], v); body = { key: m[1], value: v } } else if (m && method === 'DELETE') { db.delete(m[1]); status = 204 } else status = 404 }
    return { ok: status < 300, status, statusText: 'x', text: async () => JSON.stringify(body), json: async () => body }
  }
  return () => { globalThis.fetch = old }
}

test('store: save, list, load, replace a file of the same name, remove', async () => {
  const db = new Map(); const calls = []; const off = server(db, calls); setYear({ id: 3, label: '2026-2027', readOnly: false })
  try {
    assert.deepEqual(await listFiles(), [])
    const a = await saveFile({ name: 'Math.xlsm', reports: [rep(1), rep(2)], skipped: 1, ignored: 1 })
    assert.equal(a.replaced, false); assert.equal(a.entry.n, 2)
    assert.equal((await listFiles()).length, 1); assert.deepEqual((await loadReports(a.entry)).map((r) => r.sec), ['7 - S1', '7 - S2'])
    assert.ok([...db.keys()].every((k) => k === 'consolFiles' || /^consol_[a-z0-9]+_\d+$/.test(k)), 'only keys the database knows')
    const b = await saveFile({ name: 'math.XLSM', reports: [rep(3)] })
    assert.equal(b.replaced, true); const list = await listFiles(); assert.equal(list.length, 1); assert.deepEqual((await loadReports(list[0])).map((r) => r.sec), ['7 - S3'])
    assert.equal([...db.keys()].filter((k) => k.startsWith('consol_')).length, 1, 'the old file\'s settings were deleted')
    await saveFile({ name: 'Sci.xlsx', reports: [rep(4)] }); assert.deepEqual((await listFiles()).map((f) => f.name), ['Sci.xlsx', 'math.XLSM'])
    await removeFile(list[0].id); assert.deepEqual((await listFiles()).map((f) => f.name), ['Sci.xlsx'])
    assert.equal([...db.keys()].filter((k) => k.startsWith('consol_')).length, 1)
  } finally { off(); setYear(null) }
})
test('store: a full year says FULL and keeps what it had', async () => {
  const db = new Map(); const off = server(db); setYear({ id: 3, label: '2026-2027', readOnly: false })
  try {
    const files = Array.from({ length: MAX_FILES }, (_, i) => ({ id: `f${i}`, name: `f${i}.xlsx`, at: '2026-12-04T00:00:00Z', n: 1, chunks: 1 }))
    db.set('consolFiles', files)
    await assert.rejects(() => saveFile({ name: 'one-more.xlsx', reports: [rep(1)] }), /FULL/)
    assert.equal((await listFiles()).length, MAX_FILES)
  } finally { off(); setYear(null) }
})

test('s5: the CORRECT RESPONSE ladder is read (score, frequency, no. of correct responses), by its heading', async () => {
  const cells = mpsCells({ n: 12, tot: 425 })
  cells.C3 = 'Frequency Distribution'; cells.E3 = 'No. of Correct Response'
  const put = (s, f, e) => { const r = 63 - s; cells[`B${r}`] = s; if (f) cells[`C${r}`] = f; if (e !== null) cells[`E${r}`] = e }
  put(50, 1, null); put(35, 11, null); put(3, 0, 6); put(2, 0, 8); put(1, 0, 10)
  const { reports } = await readConsolidateFile(book([{ name: '10 - NARRA_AP', cells }]), 'x.xlsx')
  const r = reports[0]
  assert.deepEqual(r.lad, [[50, 1, null], [35, 11, null], [3, 0, 6], [2, 0, 8], [1, 0, 10]]); assert.equal(r.hasE, true); assert.equal(r.ladWarn, undefined)
  const bad = mpsCells({ n: 12, tot: 425 }); bad.E3 = 'No. of Correct Response'; bad.B13 = 50; bad.C13 = 5
  assert.match((await readConsolidateFile(book([{ name: 'S', cells: bad }]), 'x.xlsx')).reports[0].ladWarn, /add up to 5, not the 12/)
  assert.equal((await readConsolidateFile(book([{ name: 'S', cells: mpsCells() }]), 'x.xlsx')).reports[0].lad, undefined) // no ladder in the sheet
})

test('sheets Katuwang writes (sheet named CORRECT RESPONSE, "Grade 9 - Lawaan", "Term 2", group in the title or the file name) are read right', async () => {
  const { readPeriod, cleanSection } = await import('../lib/consolidateRead.js')
  assert.equal(readPeriod('Term 2 Examination (IP)').n, '2')
  assert.equal(readPeriod('Term 2 Examination (IP)').word, 'Term')
  assert.equal(cleanSection('Grade 9 - Lawaan'), '9 - LAWAAN')
})
