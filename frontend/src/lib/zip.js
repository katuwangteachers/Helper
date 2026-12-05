// Tiny ZIP reader/writer (no packages). .docx and .xlsx files are ZIP files.
// Reading uses the browser's built-in DecompressionStream (Chrome, Edge, Node 18+).

const u16 = (d, o) => d[o] | (d[o + 1] << 8)
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0
const dec = new TextDecoder('utf-8')
const enc = new TextEncoder()

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

// Returns { has(name), names, bytes(name), text(name) } or throws 'NOT_ZIP'.
export function openZip(input) {
  const d = input instanceof Uint8Array ? input : new Uint8Array(input)
  let eocd = -1
  for (let i = d.length - 22; i >= Math.max(0, d.length - 70000); i--) {
    if (u32(d, i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('NOT_ZIP')
  const count = u16(d, eocd + 10)
  let p = u32(d, eocd + 16)
  const entries = new Map()
  for (let n = 0; n < count; n++) {
    if (u32(d, p) !== 0x02014b50) throw new Error('NOT_ZIP')
    const method = u16(d, p + 10)
    const csize = u32(d, p + 20)
    const nameLen = u16(d, p + 28), extraLen = u16(d, p + 30), commentLen = u16(d, p + 32)
    const off = u32(d, p + 42)
    const name = dec.decode(d.subarray(p + 46, p + 46 + nameLen))
    entries.set(name, { method, csize, off })
    p += 46 + nameLen + extraLen + commentLen
  }
  const bytes = async (name) => {
    const e = entries.get(name)
    if (!e) return null
    const nl = u16(d, e.off + 26), el = u16(d, e.off + 28)
    const start = e.off + 30 + nl + el
    const raw = d.subarray(start, start + e.csize)
    if (e.method === 0) return raw
    if (e.method === 8) return inflateRaw(raw)
    throw new Error('NOT_ZIP')
  }
  return {
    names: [...entries.keys()],
    has: (n) => entries.has(n),
    bytes,
    text: async (n) => { const b = await bytes(n); return b ? dec.decode(b) : null },
  }
}

let crcTable
function crc32(d) {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0 }
  }
  let c = 0xffffffff
  for (let i = 0; i < d.length; i++) c = crcTable[(c ^ d[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// files: { 'path/name.xml': 'text' | Uint8Array }  ->  Uint8Array (stored, not compressed)
export function writeZip(files) {
  const parts = [], central = []
  let offset = 0
  const push = (b) => { parts.push(b); offset += b.length }
  for (const [name, content] of Object.entries(files)) {
    const nb = enc.encode(name)
    const data = typeof content === 'string' ? enc.encode(content) : content
    const crc = crc32(data)
    const lh = new Uint8Array(30 + nb.length), v = new DataView(lh.buffer)
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true)
    v.setUint16(10, 0, true); v.setUint16(12, 0x21, true)
    v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true)
    v.setUint16(26, nb.length, true)
    lh.set(nb, 30)
    const at = offset
    push(lh); push(data)
    const ch = new Uint8Array(46 + nb.length), c = new DataView(ch.buffer)
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true)
    c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true)
    c.setUint16(28, nb.length, true); c.setUint32(42, at, true)
    ch.set(nb, 46)
    central.push(ch)
  }
  const cdStart = offset
  for (const c of central) push(c)
  const end = new Uint8Array(22), e = new DataView(end.buffer)
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, central.length, true); e.setUint16(10, central.length, true)
  e.setUint32(12, offset - cdStart, true); e.setUint32(16, cdStart, true)
  push(end)
  const out = new Uint8Array(offset)
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}
