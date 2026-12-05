// Reads old Excel files (.xls, "BIFF8" inside an OLE container). No packages.
// readXls(arrayBuffer) -> [{ name, rows: string[][] }]   (numbers are turned into text)

const u16 = (d, o) => d[o] | (d[o + 1] << 8)
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0
const i32 = (d, o) => u32(d, o) | 0

// ---- OLE2 container: find the "Workbook" stream ----
function readWorkbookStream(d) {
  const SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
  if (d.length < 512 || SIG.some((b, i) => d[i] !== b)) throw new Error('NOT_XLS')
  const ssz = 1 << u16(d, 30), mssz = 1 << u16(d, 32)
  const nFat = u32(d, 44), dirStart = u32(d, 48), miniCutoff = u32(d, 56)
  const miniStart = u32(d, 60), difStart = u32(d, 68), nDif = u32(d, 72)
  const sector = (n) => d.subarray(512 + n * ssz, 512 + (n + 1) * ssz)
  const fatIds = []
  for (let i = 0; i < 109 && fatIds.length < nFat; i++) fatIds.push(u32(d, 76 + i * 4))
  let dif = difStart
  for (let k = 0; k < nDif && dif < 0xfffffff0; k++) {
    const s = sector(dif)
    for (let i = 0; i < ssz / 4 - 1 && fatIds.length < nFat; i++) fatIds.push(u32(s, i * 4))
    dif = u32(s, ssz - 4)
  }
  const fat = []
  for (const id of fatIds) { const s = sector(id); for (let i = 0; i < ssz / 4; i++) fat.push(u32(s, i * 4)) }
  const chain = (start, table) => { const out = []; let n = start, guard = 0; while (n < 0xfffffff0 && guard++ < 1e6) { out.push(n); n = table[n] } return out }
  const join = (parts, size) => { const out = new Uint8Array(parts.length * (parts[0]?.length || 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out.subarray(0, size) }
  const dirBytes = join(chain(dirStart, fat).map(sector), Infinity)
  let entry = null, root = null
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const nl = u16(dirBytes, o + 64)
    let name = ''
    for (let i = 0; i < nl / 2 - 1; i++) name += String.fromCharCode(u16(dirBytes, o + i * 2))
    const type = dirBytes[o + 66]
    const rec = { name, start: u32(dirBytes, o + 116), size: u32(dirBytes, o + 120) }
    if (type === 5) root = rec
    if (type === 2 && (name === 'Workbook' || name === 'Book') && !entry) entry = rec
  }
  if (!entry) throw new Error('NOT_XLS')
  if (entry.size >= miniCutoff) return join(chain(entry.start, fat).map(sector), entry.size)
  // small file: lives in the mini stream
  const miniFat = []
  for (const n of chain(miniStart, fat)) { const s = sector(n); for (let i = 0; i < ssz / 4; i++) miniFat.push(u32(s, i * 4)) }
  const mini = join(chain(root.start, fat).map(sector), root.size)
  return join(chain(entry.start, miniFat).map((n) => mini.subarray(n * mssz, (n + 1) * mssz)), entry.size)
}

// ---- strings ----
// Reads text that may continue into the next CONTINUE record (BIFF8 SST rule).
class Chunks {
  constructor(chunks) { this.c = chunks; this.i = 0; this.p = 0 }
  get cur() { return this.c[this.i] }
  atEnd() { return this.p >= this.cur.length }
  next() { this.i++; this.p = 0 }
  u8() { if (this.atEnd()) this.next(); return this.cur[this.p++] }
  u16() { const a = this.u8(); return a | (this.u8() << 8) }
  u32() { const a = this.u16(); return (a | (this.u16() << 16)) >>> 0 }
  skip(n) { while (n > 0) { if (this.atEnd()) this.next(); const k = Math.min(n, this.cur.length - this.p); this.p += k; n -= k } }
  chars(n, wide) {
    let s = ''
    while (n > 0) {
      if (this.atEnd()) { this.next(); wide = (this.cur[this.p++] & 1) === 1; continue }
      if (wide) {
        const k = Math.min(n, Math.floor((this.cur.length - this.p) / 2))
        if (k === 0) { this.p = this.cur.length; continue }
        for (let j = 0; j < k; j++) { s += String.fromCharCode(this.cur[this.p] | (this.cur[this.p + 1] << 8)); this.p += 2 }
        n -= k
      } else {
        const k = Math.min(n, this.cur.length - this.p)
        for (let j = 0; j < k; j++) s += String.fromCharCode(this.cur[this.p++])
        n -= k
      }
    }
    return s
  }
  xlString() {
    const cch = this.u16(), flags = this.u8()
    const wide = flags & 1, rich = flags & 8 ? this.u16() : 0, ext = flags & 4 ? this.u32() : 0
    const s = this.chars(cch, !!wide)
    this.skip(rich * 4 + ext)
    return s
  }
}

function shortString(d, o, lenBytes) { // string inside one record
  const cch = lenBytes === 2 ? u16(d, o) : d[o]
  let p = o + lenBytes
  const flags = d[p++]
  const wide = flags & 1
  if (flags & 8) p += 2
  if (flags & 4) p += 4
  let s = ''
  for (let i = 0; i < cch; i++) { s += String.fromCharCode(wide ? u16(d, p + i * 2) : d[p + i]) }
  return s
}

const f64 = (d, o) => new DataView(d.buffer, d.byteOffset + o, 8).getFloat64(0, true)
function rk(v) {
  let n
  if (v & 2) n = v >> 2
  else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, (v & 0xfffffffc) >>> 0, true); n = b.getFloat64(0, true) }
  return v & 1 ? n / 100 : n
}
const numText = (n) => (Number.isInteger(n) ? String(n) : String(+n.toPrecision(15)))

export function readXls(input) {
  const d0 = input instanceof Uint8Array ? input : new Uint8Array(input)
  const wb = readWorkbookStream(d0)
  // split into records
  const recs = []
  for (let p = 0; p + 4 <= wb.length;) {
    const type = u16(wb, p), len = u16(wb, p + 2)
    recs.push({ type, data: wb.subarray(p + 4, p + 4 + len), pos: p })
    p += 4 + len
  }
  // shared strings (SST may be followed by CONTINUE records)
  let sst = []
  const sheets = []
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i]
    if (r.type === 0x85) sheets.push({ off: u32(r.data, 0), kind: r.data[5], name: shortString(r.data, 6, 1) })
    if (r.type === 0xfc) {
      const chunks = [r.data.subarray(8)]
      while (recs[i + 1]?.type === 0x3c) chunks.push(recs[++i].data)
      const total = u32(r.data, 4), rd = new Chunks(chunks)
      sst = []
      try { for (let k = 0; k < total; k++) sst.push(rd.xlString()) } catch { /* ran out: keep what we have */ }
    }
  }
  const out = []
  for (const sh of sheets) {
    if (sh.kind !== 0) continue // worksheets only
    const rows = []
    const set = (r, c, v) => { if (v === '' || v == null) return; (rows[r] ||= [])[c] = String(v) }
    let i = recs.findIndex((r) => r.pos === sh.off)
    if (i < 0) continue
    let depth = 0, lastFormula = null
    for (i++; i < recs.length; i++) {
      const { type, data } = recs[i]
      if (type === 0x809) depth++
      else if (type === 0x0a) { if (depth === 0) break; depth-- }
      else if (type === 0xfd) set(u16(data, 0), u16(data, 2), sst[u32(data, 6)])
      else if (type === 0x204 || type === 0xd6) set(u16(data, 0), u16(data, 2), shortString(data, 6, 2))
      else if (type === 0x203) set(u16(data, 0), u16(data, 2), numText(f64(data, 6)))
      else if (type === 0x27e) set(u16(data, 0), u16(data, 2), numText(rk(i32(data, 6))))
      else if (type === 0xbd) {
        const r = u16(data, 0), c0 = u16(data, 2), n = (data.length - 6) / 6
        for (let k = 0; k < n; k++) set(r, c0 + k, numText(rk(i32(data, 4 + k * 6 + 2))))
      } else if (type === 0x06) {
        const r = u16(data, 0), c = u16(data, 2)
        if (data[6] === 0 && data[7] === 0xff && data[12] === 0xff && data[13] === 0xff) lastFormula = { r, c } // text result follows
        else if (!(data[12] === 0xff && data[13] === 0xff)) set(r, c, numText(f64(data, 6)))
      } else if (type === 0x207 && lastFormula) { set(lastFormula.r, lastFormula.c, shortString(data, 0, 2)); lastFormula = null }
    }
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r] || []
      rows[r] = Array.from({ length: row.length }, (_, c) => row[c] ?? '')
    }
    out.push({ name: sh.name, rows })
  }
  return out
}
