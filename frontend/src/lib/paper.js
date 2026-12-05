// Test paper (.docx): one Word file with the questionnaire, the answer key table and the TOS table.
// readTestPaper() fills a test from it (parts, answer key, title, subject, term, TOS table).
// makeTestPaperDocx() writes the same layout from a test, so it can be filled in Word and uploaded back.
// Question text is not kept by Katuwang (it prints bubble sheets); only the structure, the key and the TOS are read.
import { openZip, writeZip } from './zip.js'
import { detectColumns } from './tos.js'
import { MAX_ITEMS, emptyPart, itemList, fitKey, mergedCompetencies, itemsToText, romanOf, totalItems, testName } from './tests.js'

const unxml = (x) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&')
const text = (xml) => unxml(xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, ' ').replace(/<[^>]+>/g, '')).replace(/[  ]+/g, ' ').replace(/\s*\t\s*/g, '\t').trim()
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const small = new Set(['in', 'of', 'and', 'the', 'for', 'to'])
const nice = (s) => s.toLowerCase().split(/\s+/).map((w, i) => (/\d/.test(w) || /^[ivx]+$/.test(w) ? w.toUpperCase() : i && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ')
const WORDS = { one: '1', two: '2', three: '3' }

function tablesAndParagraphs(xml) {
  const body = xml.slice(xml.indexOf('<w:body'))
  const out = []
  // paragraphs outside tables and whole tables, in page order
  const re = /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p(?:\s[^>]*)?(?<!\/)>[\s\S]*?<\/w:p>/g
  for (const m of body.matchAll(re)) {
    if (m[0].startsWith('<w:tbl>')) {
      const rows = [...m[0].matchAll(/<w:tr[\s>][\s\S]*?<\/w:tr>/g)].map((tr) => [...tr[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => text(c[0])))
      out.push({ table: rows })
    } else { const t = text(m[0]); if (t) out.push({ p: t }) }
  }
  return out
}

// -> { title, subject, term, schoolYear, parts: [{...part, count, choices}], key: ['A', ...], tosGrid, notes[] } or throws Error
export async function readTestPaper(bytes) {
  const z = openZip(bytes)
  const xml = await z.text('word/document.xml')
  if (!xml) throw new Error('NOT_DOCX')
  const blocks = tablesAndParagraphs(xml)
  const out = { title: '', subject: '', term: '', schoolYear: '', parts: [], key: [], tosGrid: null, notes: [] }
  let cur = null, afterKey = false
  const newPart = (head) => {
    cur = { head, count: 0, letters: new Set() }
    out.parts.push(cur)
  }
  for (const b of blocks) {
    if (b.p) {
      const p = b.p
      if (!out.title && /(examination|exam|quiz|test)\b/i.test(p) && !/^test\s+[ivx\d]+\b/i.test(p)) {
        const m = /^(.*?)\s+in\s+(.+)$/i.exec(p)
        out.title = nice(m ? m[1] : p); if (m) out.subject = nice(m[2])
        const tm = /\bterm\s*:?\s*(\d)\b/i.exec(p); if (tm) out.term = tm[1]
      }
      const sy = /(?:s\.?y\.?|school year)\s*:?\s*(\d{4}\s*-\s*\d{4})/i.exec(p); if (sy && !out.schoolYear) out.schoolYear = sy[1].replace(/\s/g, '')
      const tw = /^term\s*:\s*(one|two|three|\d)\b/i.exec(p); if (tw && !out.term) out.term = WORDS[tw[1].toLowerCase()] || tw[1]
      if (/^answer key\b/i.test(p)) { afterKey = true; cur = null; continue }
      if (afterKey) continue
      if (/^test\s+([ivxlc]+|\d+)\b/i.test(p)) { newPart(p); continue }
      if (/^\d{1,3}[.)](\s|$)/.test(p)) { if (!cur) newPart(''); cur.count++ }
    } else {
      const t = b.table
      const flat = t.flat().filter(Boolean)
      if (!flat.length) continue
      const head = t[0].map((c) => c.toLowerCase())
      if (head.includes('item') && head.includes('answer')) { // answer key table: Item | Answer (| Item | Answer)
        for (const r of t.slice(1)) for (let c = 0; c + 1 < r.length; c += 2) {
          const n = parseInt(r[c], 10), a0 = String(r[c + 1] || '').trim().toUpperCase(), a = a0 === 'TRUE' ? 'T' : a0 === 'FALSE' ? 'F' : a0
          if (n >= 1 && n <= MAX_ITEMS && a) out.key[n - 1] = a
        }
        continue
      }
      if (flat.every((c) => /^[A-Z][.)](\s|$)/.test(c))) { if (cur) flat.forEach((c) => cur.letters.add(c[0])); continue }
      const d = detectColumns(t)
      if (d.found && d.map.name >= 0 && (d.map.items !== -1 || d.map.count >= 0) && (!out.tosGrid || t.length > out.tosGrid.length)) out.tosGrid = t
    }
  }
  out.parts = out.parts.filter((p) => p.count > 0).map((p) => {
    const tf = /true\s*(or|\/)\s*false|write\s+true/i.test(p.head)
    const top = [...p.letters].sort().pop() || 'D'
    const choices = Math.max(2, Math.min(4, top.charCodeAt(0) - 64))
    return { ...emptyPart(tf ? 'tf' : 'mc'), count: Math.min(p.count, MAX_ITEMS), choices }
  })
  if (!out.parts.length && !out.key.length && !out.tosGrid) throw new Error('NO_PAPER')
  const total = out.parts.reduce((n, p) => n + p.count, 0)
  if (out.key.length && total && out.key.length !== total) out.notes.push(`The key has ${out.key.length} answers but the questionnaire has ${total} items.`)
  out.key = Array.from(out.key, (a) => a || '')
  return out
}

// ---- writing the same layout ----
const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')
const P = (t, o = {}) => `<w:p>${o.center ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : ''}<w:r>${o.bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`
const TC = (t, w, bold) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${P(t, { bold })}</w:tc>`
const TABLE = (rows, widths, boldFirst) => `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders></w:tblPr>${rows.map((r, i) => `<w:tr>${r.map((c, k) => TC(c, widths[k], boldFirst && i === 0)).join('')}</w:tr>`).join('')}</w:tbl>`

export function makeTestPaperDocx(test, info = {}) {
  const items = itemList(test), key = fitKey(test).key
  const subjectLine = [testName(test) === 'Untitled test' ? `TERM ${test.term} EXAMINATION` : testName(test), test.subject].filter(Boolean).join(' IN ').toUpperCase()
  const parts = []
  parts.push(P(subjectLine, { bold: true, center: true }), P(`S.Y. ${info.schoolYear || test.schoolYear || ''}`, { center: true }))
  parts.push(TABLE([['Name: __________________________________', 'Score: __________']], [6500, 3000]), P(''))
  test.parts.forEach((p, i) => {
    const kind = p.type === 'tf' ? 'Write True if the statement is correct, False if it is not.' : p.type === 'pool' ? 'Choose the answer from the word pool.' : 'Choose the letter of the best answer.'
    parts.push(P(`TEST ${romanOf(i)}. ${kind}`, { bold: true }))
    for (const it of items.filter((x) => x.partIndex === i)) {
      parts.push(P(`${it.n}.\t`))
      if (p.type === 'mc') parts.push(TABLE(Array.from({ length: p.choices }, (_, k) => [`${String.fromCharCode(65 + k)}.\t`]), [9000]))
    }
  })
  parts.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`, P('ANSWER KEY', { bold: true, center: true }), P(subjectLine, { center: true }))
  const half = Math.ceil(items.length / 2), rows = [['Item', 'Answer', 'Item', 'Answer']]
  for (let i = 0; i < half; i++) rows.push([String(i + 1), key[i] || '', items[i + half] ? String(i + half + 1) : '', items[i + half] ? key[i + half] || '' : ''])
  parts.push(TABLE(rows, [1500, 2500, 1500, 2500], true), `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`)
  parts.push(P('TABLE OF SPECIFICATION', { bold: true, center: true }), P(`SCHOOL YEAR ${info.schoolYear || test.schoolYear || ''}`, { center: true }), P(`LEARNING AREA: ${(test.subject || '').toUpperCase()}`), P(`TERM: ${test.term}`))
  const total = totalItems(test) || 1
  const list = mergedCompetencies(test).list
  const tos = [['Learning Competencies', 'No of items', 'Percentage', 'Item placement']]
  for (const c of list.length ? list : [{ name: '', items: [] }, { name: '', items: [] }]) tos.push([c.name, c.items.length ? String(c.items.length) : '', c.items.length ? `${Math.round((c.items.length / total) * 10000) / 100}%` : '', itemsToText(c.items)])
  tos.push(['TOTAL', String(list.reduce((n, c) => n + c.items.length, 0) || ''), list.length ? '100%' : '', ''])
  parts.push(TABLE(tos, [4600, 1400, 1500, 2000], true))
  const doc = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${parts.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`
  return writeZip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': doc,
  })
}
export const testPaperName = (test) => `Test-paper-${String(testName(test)).replace(/[^\w.-]+/g, '_')}.docx`
