// Export the answer sheets as a PDF or a Word file (s12d). No packages: the PDF is written by hand from the
// same drawing items the Print page draws (lib/sheet.js), so the PDF is vector (sharp at any zoom, text stays text).
// The Word file holds one full-page picture per page (300 dpi), so it looks exactly like the PDF.
import { writeZip } from './zip.js'

const MM = 72 / 25.4 // millimetres to PDF points

// ---- text: Helvetica widths (per 1000 em) for codes 32 to 255, regular and bold ----
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500]
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,556,278,556,500,1000,556,556,333,1000,667,333,1000,556,611,556,556,278,278,500,500,350,556,1000,333,1000,556,333,944,556,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]
const SPECIAL = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f }

// Unicode text to WinAnsi (cp1252) bytes; anything else becomes "?".
export function winAnsi(text) {
  const out = []
  for (const ch of String(text ?? '')) {
    const cp = ch.codePointAt(0)
    if (cp >= 32 && cp < 127) out.push(cp)
    else if (cp >= 160 && cp < 256) out.push(cp)
    else if (SPECIAL[ch]) out.push(SPECIAL[ch])
    else if (cp === 9 || cp === 10 || cp === 13) out.push(32)
    else out.push(63)
  }
  return out
}
export function textWidth(text, size, bold = false) {
  const t = bold ? W_BOLD : W_REG
  let n = 0
  for (const c of winAnsi(text)) n += c >= 32 ? t[c - 32] ?? 556 : 556
  return (n / 1000) * size
}

// ---- small helpers ----
const enc = new TextEncoder()
const num = (n) => String(Math.round(n * 1000) / 1000)
const hex = (c) => {
  if (!c || c === 'none') return null
  let h = String(c).replace('#', '')
  if (h.length === 3) h = h.split('').map((x) => x + x).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return null
  return [0, 2, 4].map((i) => num(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ')
}
const pdfStr = (bytes) => '(' + bytes.map((b) => (b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 32 || b > 126 ? '\\' + b.toString(8).padStart(3, '0') : String.fromCharCode(b))).join('') + ')'
const cat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

// zlib "deflate" when the browser can (all current Chrome/Edge can); otherwise the bytes are kept as they are.
async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch { return null }
}

// One drawing item to PDF operators. The page is drawn top-left origin in mm (the caller flips the page once),
// so text uses a flipped text matrix to stay upright.
const FONT_OF = (e) => (e.bold ? (e.italic ? 'F4' : 'F2') : e.italic ? 'F3' : 'F1')
function itemOps(e, imgName) {
  const fill = hex(e.fill), stroke = hex(e.stroke)
  const sw = e.sw ?? 1
  const paint = (f, s) => (f && s ? 'B' : f ? 'f' : s ? 'S' : 'n')
  const style = (f, s) => `${f ? `${f} rg ` : ''}${s ? `${s} RG ${num(sw)} w ` : ''}`
  if (e.t === 'rect') return `q ${style(fill, stroke)}${num(e.x)} ${num(e.y)} ${num(e.w)} ${num(e.h)} re ${paint(fill, stroke)} Q\n`
  if (e.t === 'circle') {
    const k = 0.5523 * e.r, { x, y, r } = e
    return `q ${style(fill, stroke)}${num(x + r)} ${num(y)} m ${num(x + r)} ${num(y + k)} ${num(x + k)} ${num(y + r)} ${num(x)} ${num(y + r)} c ${num(x - k)} ${num(y + r)} ${num(x - r)} ${num(y + k)} ${num(x - r)} ${num(y)} c ${num(x - r)} ${num(y - k)} ${num(x - k)} ${num(y - r)} ${num(x)} ${num(y - r)} c ${num(x + k)} ${num(y - r)} ${num(x + r)} ${num(y - k)} ${num(x + r)} ${num(y)} c ${paint(fill, stroke)} Q\n`
  }
  if (e.t === 'line') {
    const dash = e.dash ? `[${String(e.dash).replace(/[, ]+/g, ' ')}] 0 d ` : ''
    return `q ${style(null, stroke || '0 0 0')}${dash}${num(e.x1)} ${num(e.y1)} m ${num(e.x2)} ${num(e.y2)} l S Q\n`
  }
  if (e.t === 'image' && imgName) return `q ${num(e.dw)} 0 0 ${num(-e.dh)} ${num(e.dx)} ${num(e.dy + e.dh)} cm /${imgName} Do Q\n`
  if (e.t === 'text') {
    const w = textWidth(e.text, e.size, !!e.bold)
    const x = e.anchor === 'middle' ? e.x - w / 2 : e.anchor === 'end' ? e.x - w : e.x
    return `BT /${FONT_OF(e)} ${num(e.size)} Tf ${hex(e.fill) || '0 0 0'} rg 1 0 0 -1 ${num(x)} ${num(e.y)} Tm ${pdfStr(winAnsi(e.text))} Tj ET\n`
  }
  return ''
}

// ---- pictures (the school logo) ----
// Turn each logo into plain RGB pixels (on white) once; PDF and Word both use it. Needs a browser; returns an empty map elsewhere.
export async function prepareImages(layout) {
  const map = new Map()
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return map
  for (const pg of layout.pages) for (const e of pg.els) {
    if (e.t !== 'image' || !e.href || map.has(e.href)) continue
    try {
      const bmp = await createImageBitmap(await (await fetch(e.href)).blob())
      const c = document.createElement('canvas')
      c.width = bmp.width; c.height = bmp.height
      const ctx = c.getContext('2d')
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(bmp, 0, 0)
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      const rgb = new Uint8Array(c.width * c.height * 3)
      for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2] }
      map.set(e.href, { w: c.width, h: c.height, rgb, bmp })
    } catch { /* a logo that cannot be read is left out */ }
  }
  return map
}
// "meet" fit of the picture inside its box, centred (the same as the on-screen SVG).
function fitted(e, img) {
  const s = Math.min(e.w / img.w, e.h / img.h)
  const dw = img.w * s, dh = img.h * s
  return { ...e, dx: e.x + (e.w - dw) / 2, dy: e.y + (e.h - dh) / 2, dw, dh }
}

// ---- PDF ----
// groups = physicalPages(layout, copies, perPage); geo = pageGeometry(opts). Returns the file as bytes.
export async function sheetPdf({ layout, groups, geo, images = new Map(), title = 'Answer sheets' }) {
  const objs = [] // index = object number - 1; each is bytes
  const add = (bytes) => { objs.push(bytes); return objs.length }
  const text = (s) => enc.encode(s)
  const stream = async (dict, bytes, packed = true) => {
    const z = packed ? await deflate(bytes) : null
    const body = z && z.length < bytes.length ? z : bytes
    const filter = body === bytes ? '' : ' /Filter /FlateDecode'
    return cat([text(`<< ${dict}${filter} /Length ${body.length} >>\nstream\n`), body, text('\nendstream')])
  }

  const catalog = add(null), pages = add(null)
  const fonts = {}
  for (const [name, base] of [['F1', 'Helvetica'], ['F2', 'Helvetica-Bold'], ['F3', 'Helvetica-Oblique'], ['F4', 'Helvetica-BoldOblique']]) {
    fonts[name] = add(text(`<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`))
  }
  // pictures
  const imgObj = new Map()
  for (const [href, im] of images) {
    imgObj.set(href, { n: add(await stream(`/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8`, im.rgb)), name: `Im${imgObj.size + 1}` })
  }
  const res = `/Font << ${Object.entries(fonts).map(([k, v]) => `/${k} ${v} 0 R`).join(' ')} >>${imgObj.size ? ` /XObject << ${[...imgObj.values()].map((o) => `/${o.name} ${o.n} 0 R`).join(' ')} >>` : ''}`
  // one form per distinct sheet page
  const formOf = new Map()
  for (const pg of layout.pages) {
    const ops = [`1 1 1 rg 0 0 ${num(layout.w)} ${num(layout.h)} re f\n`]
    for (const e of pg.els) {
      if (e.t === 'image') {
        const io = imgObj.get(e.href), im = images.get(e.href)
        if (io && im) ops.push(itemOps(fitted(e, im), io.name))
      } else ops.push(itemOps(e))
    }
    formOf.set(pg, add(await stream(`/Type /XObject /Subtype /Form /BBox [0 0 ${num(layout.w)} ${num(layout.h)}] /Resources << ${res} >>`, text(ops.join('')))))
  }
  // physical pages: flip once (mm, top-left origin), place each sheet (shrunk in a cell for 2 or 4 per page), cut lines
  const pageIds = []
  const mediaBox = `[0 0 ${num(geo.pageW * MM)} ${num(geo.pageH * MM)}]`
  for (const group of groups) {
    let c = `q ${num(MM)} 0 0 ${num(-MM)} 0 ${num(geo.pageH * MM)} cm\n`
    group.forEach((pg, i) => { const cell = geo.cells[i]; c += `q ${num(cell.s)} 0 0 ${num(cell.s)} ${num(cell.x)} ${num(cell.y)} cm /Fm${formOf.get(pg)} Do Q\n` })
    for (const l of geo.cuts) c += `q 0.6 0.6 0.6 RG 0.25 w [2 1.5] 0 d ${num(l.x1)} ${num(l.y1)} m ${num(l.x2)} ${num(l.y2)} l S Q\n`
    c += 'Q\n'
    const cn = add(await stream('', text(c), false))
    const forms = group.map((pg) => `/Fm${formOf.get(pg)} ${formOf.get(pg)} 0 R`)
    pageIds.push(add(text(`<< /Type /Page /Parent ${pages} 0 R /MediaBox ${mediaBox} /Resources << /XObject << ${[...new Set(forms)].join(' ')} >> >> /Contents ${cn} 0 R >>`)))
  }
  objs[pages - 1] = text(`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((n) => `${n} 0 R`).join(' ')}] >>`)
  objs[catalog - 1] = text(`<< /Type /Catalog /Pages ${pages} 0 R >>`)
  const info = add(text(`<< /Title ${pdfStr(winAnsi(title))} /Producer (Katuwang) /Creator (Katuwang) >>`))

  const parts = [text('%PDF-1.5\n%\u00e2\u00e3\u00cf\u00d3\n')]
  let offset = parts[0].length
  const at = []
  objs.forEach((o, i) => {
    at.push(offset)
    const head = text(`${i + 1} 0 obj\n`), tail = text('\nendobj\n')
    parts.push(head, o, tail)
    offset += head.length + o.length + tail.length
  })
  const xref = [`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`, ...at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`)].join('')
  parts.push(text(`${xref}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`))
  return cat(parts)
}

// ---- pictures of whole pages (for Word) ----
export function drawGroup(ctx, layout, group, geo, images = new Map()) {
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, geo.pageW, geo.pageH)
  group.forEach((pg, i) => {
    const cell = geo.cells[i]
    ctx.save()
    ctx.translate(cell.x, cell.y); ctx.scale(cell.s, cell.s)
    for (const e of pg.els) {
      const fill = e.fill && e.fill !== 'none' ? e.fill : null, stroke = e.stroke && e.stroke !== 'none' ? e.stroke : null
      if (e.t === 'rect') {
        if (fill) { ctx.fillStyle = fill; ctx.fillRect(e.x, e.y, e.w, e.h) }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = e.sw ?? 1; ctx.strokeRect(e.x, e.y, e.w, e.h) }
      } else if (e.t === 'circle') {
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2)
        if (fill) { ctx.fillStyle = fill; ctx.fill() }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = e.sw ?? 1; ctx.stroke() }
      } else if (e.t === 'line') {
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2)
        ctx.strokeStyle = stroke || '#000'; ctx.lineWidth = e.sw ?? 1; ctx.setLineDash(e.dash ? String(e.dash).split(/[, ]+/).map(Number) : []); ctx.stroke(); ctx.setLineDash([])
      } else if (e.t === 'image') {
        const im = images.get(e.href)
        if (im?.bmp) { const f = fitted(e, im); ctx.drawImage(im.bmp, f.dx, f.dy, f.dw, f.dh) }
      } else if (e.t === 'text') {
        ctx.font = `${e.italic ? 'italic ' : ''}${e.bold ? 'bold ' : ''}${e.size}px Arial, Helvetica, sans-serif`
        ctx.fillStyle = e.fill || '#000'
        ctx.textAlign = e.anchor === 'middle' ? 'center' : e.anchor === 'end' ? 'right' : 'left'
        ctx.textBaseline = 'alphabetic'
        ctx.fillText(e.text, e.x, e.y)
      }
    }
    ctx.restore()
  })
  ctx.save()
  for (const l of geo.cuts) {
    ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2)
    ctx.strokeStyle = '#999'; ctx.lineWidth = 0.25; ctx.setLineDash([2, 1.5]); ctx.stroke()
  }
  ctx.restore()
}

async function pagePng(layout, group, geo, images, dpi) {
  const px = dpi / 25.4
  const c = document.createElement('canvas')
  c.width = Math.round(geo.pageW * px); c.height = Math.round(geo.pageH * px)
  const ctx = c.getContext('2d')
  ctx.scale(px, px)
  drawGroup(ctx, layout, group, geo, images)
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'))
  return new Uint8Array(await blob.arrayBuffer())
}

// ---- Word (.docx): one full-page picture per page ----
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
const escXml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// pngs: one PNG per distinct page; order: index into pngs for each page of the document.
export function docxFromPages({ pngs, order, pageW, pageH, title = 'Answer sheets' }) {
  const emu = (mm) => Math.round(mm * 36000)
  const twip = (mm) => Math.round(mm * 56.6929)
  const cx = emu(pageW), cy = emu(pageH)
  const body = order.map((idx, i) => {
    const id = i + 1
    return `<w:p><w:pPr>${i ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr><w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + id}" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Answer sheet ${id}" descr="Answer sheet page ${id}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="sheet${idx + 1}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${idx + 1}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p>`
  }).join('')
  const sect = `<w:sectPr><w:pgSz w:w="${twip(pageW)}" w:h="${twip(pageH)}"${pageW > pageH ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    'docProps/core.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escXml(title)}</dc:title><dc:creator>Katuwang</dc:creator></cp:coreProperties>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`,
    'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${pngs.map((_, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/sheet${i + 1}.png"/>`).join('')}</Relationships>`,
  }
  pngs.forEach((p, i) => { files[`word/media/sheet${i + 1}.png`] = p })
  return writeZip(files)
}

// groups -> distinct pages (a sheet laid out the same way is drawn once) and the order to use them.
export function distinctGroups(layout, groups) {
  const keys = new Map(), list = [], order = []
  for (const g of groups) {
    const key = g.map((pg) => layout.pages.indexOf(pg)).join(',')
    if (!keys.has(key)) { keys.set(key, list.length); list.push(g) }
    order.push(keys.get(key))
  }
  return { list, order }
}

export async function sheetDocx({ layout, groups, geo, images = new Map(), title = 'Answer sheets', dpi = 300 }) {
  const { list, order } = distinctGroups(layout, groups)
  const pngs = []
  for (const g of list) pngs.push(await pagePng(layout, g, geo, images, dpi))
  return docxFromPages({ pngs, order, pageW: geo.pageW, pageH: geo.pageH, title })
}

// ---- saving ----
export const exportFileName = (name, ext, isKey) => {
  const base = String(name || 'Answer sheets').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Answer sheets'
  return `${isKey ? 'Key sheet - ' : 'Answer sheets - '}${base}.${ext}`
}
export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
export function saveBytes(bytes, fileName, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
