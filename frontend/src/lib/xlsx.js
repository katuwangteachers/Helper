// Reads new Excel files (.xlsx). No packages; uses zip.js and plain text matching.
// readXlsx(arrayBuffer) -> [{ name, rows: string[][] }]
import { openZip } from './zip.js'

const unxml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&')
const textRuns = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join('')
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1 }

export async function readXlsx(input) {
  const z = openZip(input)
  if (!z.has('xl/workbook.xml')) throw new Error('NOT_XLSX')
  const wbXml = await z.text('xl/workbook.xml')
  const relXml = (await z.text('xl/_rels/workbook.xml.rels')) || ''
  const rels = {}
  for (const m of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]*)"/.exec(m[0])?.[1], t = /Target="([^"]*)"/.exec(m[0])?.[1]
    if (id && t) rels[id] = t.startsWith('/') ? t.slice(1) : 'xl/' + t
  }
  const sstXml = await z.text('xl/sharedStrings.xml')
  const sst = sstXml ? [...sstXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textRuns(m[1])) : []
  const out = []
  for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const name = unxml(/name="([^"]*)"/.exec(m[0])?.[1] || '')
    const rid = /r:id="([^"]*)"/.exec(m[0])?.[1]
    const path = rels[rid]
    const xml = path ? await z.text(path) : null
    if (!xml) continue
    const rows = []
    for (const cm of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], body = cm[2] || ''
      const ref = /\br="([A-Z]+)(\d+)"/.exec(attrs)
      if (!ref) continue
      const type = /\bt="([^"]*)"/.exec(attrs)?.[1]
      let v = ''
      if (type === 'inlineStr') v = textRuns(body)
      else {
        const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
        if (raw !== undefined) {
          if (type === 's') v = sst[+raw] ?? ''
          else if (type === 'str' || type === 'e') v = unxml(raw)
          else if (type === 'b') v = raw === '1' ? 'TRUE' : 'FALSE'
          else { const n = Number(raw); v = Number.isFinite(n) ? (Number.isInteger(n) ? String(n) : String(+n.toPrecision(15))) : raw }
        }
      }
      if (v === '') continue
      const r = +ref[2] - 1
      ;(rows[r] ||= [])[colIndex(ref[1])] = v
    }
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r] || []
      rows[r] = Array.from({ length: row.length }, (_, c) => row[c] ?? '')
    }
    out.push({ name, rows })
  }
  return out
}
