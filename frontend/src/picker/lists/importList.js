// picker S7: import a list from a .txt, .csv or .xlsx file (pure; no React, no storage).
// First column of the first sheet. Returns { texts, error }. Items are cleaned later by makeItems().
// NOTE: the app's own xlsx reader was not available in S7, so this file has a small reader of its own
// (zip central directory + DecompressionStream). If the app's reader is shared later, swap xlsxFirstColumn only.
import { MAX_ITEMS } from './items.js'

export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const IMPORT_EXT = ['.txt', '.csv', '.xlsx']

const ext = (name) => { const m = /\.[^./\\]+$/.exec(String(name || '').toLowerCase()); return m ? m[0] : '' }
const tidy = (rows) => rows.map((s) => String(s ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)

// Text bytes -> string. UTF-8 (BOM dropped), UTF-16 with BOM, else Windows-1252 when UTF-8 is invalid.
export function decodeText(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u.subarray(2))
  if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(u.subarray(2))
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u).replace(/^\uFEFF/, '') } catch { return new TextDecoder('windows-1252').decode(u) }
}

// .txt: one item per line.
export const txtItems = (text) => tidy(String(text).split(/\r?\n/))

// .csv: first column. Handles quotes, doubled quotes, commas/semicolons/tabs, quoted line breaks.
export function csvFirstColumn(text) {
  const s = String(text).replace(/^\uFEFF/, '')
  const first = s.split(/\r?\n/, 1)[0] || ''
  const sep = [',', ';', '\t'].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0]
  const d = sep[1] > 1 ? sep[0] : ','
  const col = []
  let cell = ''; let inQ = false; let atFirst = true
  const endRow = () => { col.push(cell); cell = ''; atFirst = true }
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (inQ) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else inQ = false } else cell += ch
    } else if (ch === '"' && cell === '' && atFirst) inQ = true
    else if (ch === d) { if (atFirst) { atFirst = false; col.push(cell); cell = '' } }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; if (atFirst) endRow(); else { cell = ''; atFirst = true } }
    else if (atFirst) cell += ch
  }
  if (atFirst && (cell !== '' || s.length)) col.push(cell)
  return tidy(col)
}

// ---- .xlsx: zip -> workbook -> first sheet -> column A ----
const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

async function inflateRaw(data) {
  const ds = new DecompressionStream('deflate-raw')
  const w = ds.writable.getWriter(); w.write(data); w.close()
  return new Uint8Array(await new Response(ds.readable).arrayBuffer())
}

// All entries of a zip as { name: () => Promise<Uint8Array> }.
export function readZip(bytes) {
  const b = bytes
  let e = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65536); i--) if (u32(b, i) === 0x06054b50) { e = i; break }
  if (e < 0) throw new Error('zip')
  const n = u16(b, e + 10); let p = u32(b, e + 16)
  const files = {}
  for (let k = 0; k < n; k++) {
    if (u32(b, p) !== 0x02014b50) throw new Error('zip')
    const method = u16(b, p + 10); const csize = u32(b, p + 20); const nlen = u16(b, p + 28); const xlen = u16(b, p + 30); const clen = u16(b, p + 32); const lo = u32(b, p + 42)
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen))
    files[name] = async () => {
      const ln = u16(b, lo + 26); const lx = u16(b, lo + 28); const start = lo + 30 + ln + lx
      const raw = b.subarray(start, start + csize)
      if (method === 0) return raw
      if (method === 8) return inflateRaw(raw)
      throw new Error('zip')
    }
    p += 46 + nlen + xlen + clen
  }
  return files
}

const unxml = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const textOf = (xml) => unxml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''))
const attr = (tag, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag); return m ? unxml(m[1]) : '' }

export async function xlsxFirstColumn(bytes) {
  const z = readZip(bytes)
  const get = async (n) => (z[n] ? new TextDecoder().decode(await z[n]()) : '')
  // first sheet = first <sheet> in workbook order -> its relationship target
  const wb = await get('xl/workbook.xml'); const rels = await get('xl/_rels/workbook.xml.rels')
  const sh = /<sheet\b[^>]*>/.exec(wb)
  let path = 'xl/worksheets/sheet1.xml'
  if (sh) {
    const rid = attr(sh[0], 'r:id')
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === rid)
    if (rel) { const t = attr(rel, 'Target'); path = t.startsWith('/') ? t.slice(1) : 'xl/' + t }
  }
  if (!z[path]) throw new Error('sheet')
  const sst = await get('xl/sharedStrings.xml')
  const shared = [...sst.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
  const xml = await get(path)
  const out = []
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], 'r')
      if (!/^A\d*$/i.test(ref)) continue
      const t = attr(c[1], 't'); const body = c[2] || ''
      const v = (/<v>([\s\S]*?)<\/v>/.exec(body) || [])[1]
      let val = ''
      if (t === 's') val = shared[Number(v)] ?? ''
      else if (t === 'inlineStr') val = textOf(body)
      else if (v !== undefined) val = unxml(v)
      out.push(val)
    }
  }
  return tidy(out)
}

// A picked File (or { name, arrayBuffer() }) -> { texts, error, cut }. Never throws.
export async function importFile(file) {
  const name = file?.name || ''
  const x = ext(name)
  if (!IMPORT_EXT.includes(x)) return { texts: [], error: 'Choose a .txt, .csv or .xlsx file.', cut: false }
  if ((file.size ?? 0) > MAX_FILE_BYTES) return { texts: [], error: 'That file is too big (5 MB at most).', cut: false }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const texts = x === '.xlsx' ? await xlsxFirstColumn(bytes) : x === '.csv' ? csvFirstColumn(decodeText(bytes)) : txtItems(decodeText(bytes))
    if (!texts.length) return { texts: [], error: 'No items found in the first column.', cut: false }
    return { texts: texts.slice(0, MAX_ITEMS), error: '', cut: texts.length > MAX_ITEMS }
  } catch {
    return { texts: [], error: 'This file could not be read.', cut: false }
  }
}
