// sheets S1: the checked answer sheets as Excel sheets, added to a results package or saved on their own.
//   CHECKED SHEETS          one row per learner: score, right / wrong / no answer, then the answer read for every item (green right, red wrong, blue two bubbles)
//   ANSWER SHEET PICTURES   the picture of every checked sheet (rings drawn on it), one under the other with the learner's name above
// addCheckedSheets(bytes, ...) opens a finished .xlsx (the plain package or the TR template one), adds the two sheets after the others and writes it again.
import { openZip, writeZip } from './zip.js'
import { S, grid, top, sheetXml, pngBytes, STYLES, esc } from './resultsPackage.js'
import { mergeStyles } from './resultsTemplate.js'
import { itemRows, tally, sheetRecords } from './sheetPics.js'
import { learnerName, sortLearners } from './classes.js'
import { setLettersOf, keyForSet, itemList } from './tests.js'
import { testStem, fileOf } from './fileNames.js'

export const CHECKED_NAME = 'CHECKED SHEETS'
export const PICTURES_NAME = 'ANSWER SHEET PICTURES'
export const checkedFileName = (test, cls, year) => fileOf(testStem(test, cls, year), 'Checked answer sheets', 'xlsx')

const EMU_CM = 360000, PIC_W = 12 * EMU_CM, ROW_EMU = 190500 // a picture 12 cm wide; a default row is 15 pt

// rows: [{ learner, rec, pics: [{ page, bytes, w, h }] }] in the order they are listed. `render(pic, rec, test)` -> { bytes, w, h } (the canvas job, given by the caller).
export async function checkedRows({ test, records, learners, pics = [], render = null }) {
  const byId = new Map(learners.map((l) => [l.id, l]))
  const order = sortLearners(learners, true).map((l) => l.id)
  const recs = sheetRecords(records).filter((r) => byId.has(r.learnerId)).sort((a, b) => order.indexOf(a.learnerId) - order.indexOf(b.learnerId))
  const out = []
  for (const rec of recs) {
    const mine = []
    for (const pic of pics.filter((p) => p.learnerId === rec.learnerId).sort((a, b) => a.page - b.page)) {
      if (!render) continue
      try { mine.push({ page: pic.page, ...(await render(pic, rec, test)) }) } catch { /* this picture is left out; the answers stay */ }
    }
    out.push({ learner: byId.get(rec.learnerId), rec, pics: mine })
  }
  return out
}

const stateStyle = { good: S.green, bad: S.red, warn: S.blue }

export function checkedGrids({ school, test, cls, head = '', rows }) {
  const items = itemList(test), N = items.length
  const sheets = []
  // 1 one row per learner
  {
    const g = grid(), heads = ['No.', 'Learner', 'LRN', 'Score', 'Total', 'Right', 'Wrong', 'No answer', 'Check?']
    const W = heads.length + N
    let r = top(g, W, school, CHECKED_NAME, test, cls)
    heads.forEach((t, c) => g.put(r, c, t, S.head)); items.forEach((it, i) => g.put(r, heads.length + i, it.n, S.head)); r++
    const letters = setLettersOf(test)
    if (letters.length > 1 || rows.some((x) => (x.rec.set || 'A') !== 'A')) {
      for (const L of letters.length ? letters : ['A']) { const { key } = keyForSet(test, L); g.text(r, 0, 8, `Answer key · Set ${L}`, S.head); key.forEach((k, i) => g.put(r, heads.length + i, k || '–', S.head)); r++ }
    } else { const { key } = keyForSet(test, 'A'); g.text(r, 0, 8, 'Answer key', S.head); key.forEach((k, i) => g.put(r, heads.length + i, k || '–', S.head)); r++ }
    rows.forEach((x, i) => {
      const ir = itemRows(test, x.rec), t = tally(ir), by = new Map(ir.map((q) => [q.n, q]))
      g.put(r, 0, i + 1, S.mid); g.put(r, 1, learnerName(x.learner), S.box); g.put(r, 2, x.learner.lrn || '', S.mid)
      g.put(r, 3, x.rec.score === null || x.rec.score === undefined ? '' : x.rec.score, S.mid); g.put(r, 4, x.rec.total ?? '', S.mid)
      g.put(r, 5, t.right, S.mid); g.put(r, 6, t.wrong, S.mid); g.put(r, 7, t.none, S.mid); g.put(r, 8, x.rec.status === 'check' ? 'Needs a look' : '', S.mid)
      items.forEach((it, k) => {
        const q = by.get(it.n)
        g.put(r, heads.length + k, !q ? '' : q.state === 'void' ? 'void' : q.state === 'warn' ? q.a : q.a || '–', q ? stateStyle[q.state] || S.mid : S.mid)
      })
      r++
    })
    r += 1; g.text(r, 0, 8, 'Green = right, red = wrong, blue = two bubbles were shaded, – = no answer. These are the answers saved when the paper was checked (with your fixes).', S.plain)
    sheets.push({ name: CHECKED_NAME, g, widths: [6, 34, 16, 8, 8, 8, 8, 10, 14, ...Array(N).fill(5)], landscape: true })
  }
  // 2 the pictures
  const shown = rows.flatMap((x, i) => x.pics.map((p) => ({ x, p, i })))
  if (shown.length) {
    const g = grid(), pics = []
    let r = top(g, 8, school, PICTURES_NAME, test, cls)
    for (const { x, p, i } of shown) {
      const total = x.rec.total ?? ''
      g.text(r, 0, 8, `${i + 1}. ${learnerName(x.learner)} · Page ${p.page} · Score ${x.rec.score ?? '–'} / ${total}`, S.bold)
      const cx = PIC_W, cy = Math.round(PIC_W * (p.h / p.w))
      pics.push({ row: r + 1, cx, cy, bytes: p.bytes, name: `${learnerName(x.learner)} page ${p.page}` })
      r += 1 + Math.ceil(cy / ROW_EMU) + 2
    }
    sheets.push({ name: PICTURES_NAME, g, widths: [10, 10, 10, 10, 10, 10, 10, 10], landscape: false, pics })
  }
  return sheets
}

const xh = '<?xml version="1.0" encoding="UTF-8"?>'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PK = 'http://schemas.openxmlformats.org/package/2006/relationships'
const seal = (rid) => `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>60000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>30000</xdr:rowOff></xdr:from><xdr:ext cx="640080" cy="640080"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="School seal"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="640080" cy="640080"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`
const picAnchor = (p, id, rid) => `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>60000</xdr:colOff><xdr:row>${p.row}</xdr:row><xdr:rowOff>30000</xdr:rowOff></xdr:from><xdr:ext cx="${p.cx}" cy="${p.cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${esc(p.name)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${p.cx}" cy="${p.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`

// A workbook with no sheets yet (for "export on its own").
const skeleton = () => ({
  '[Content_Types].xml': `${xh}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
  '_rels/.rels': `${xh}<Relationships xmlns="${PK}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml': `${xh}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `${xh}<Relationships xmlns="${PK}"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  'xl/styles.xml': STYLES,
})

// `bytes` = a finished .xlsx, or null for a new workbook that holds only these sheets. Returns the new bytes (the same bytes when there is nothing to add).
export async function addCheckedSheets(bytes, { school, test, cls, head = '', rows }) {
  if (!rows?.length) return bytes
  const files = {}
  if (bytes) { const zip = openZip(bytes); for (const n of zip.names) { if (!n.endsWith('/')) files[n] = await zip.bytes(n) } } else Object.assign(files, skeleton())
  const dec = new TextDecoder(), text = (n) => (typeof files[n] === 'string' ? files[n] : dec.decode(files[n]))
  const st = mergeStyles(text('xl/styles.xml'), STYLES) // our styles go after the ones already there
  files['xl/styles.xml'] = st.xml
  const sealBytes = pngBytes(school?.logo)
  let wb = text('xl/workbook.xml'), rels = text('xl/_rels/workbook.xml.rels'), ct = text('[Content_Types].xml')
  const last = Math.max(0, ...Object.keys(files).map((k) => Number((/^xl\/worksheets\/sheet(\d+)\.xml$/.exec(k) || [])[1] || 0)))
  const lastId = Math.max(0, ...[...wb.matchAll(/sheetId="(\d+)"/g)].map((m) => Number(m[1])))
  const tags = [], relTags = [], ctTags = []
  if (!/Extension="jpg"/.test(ct)) ctTags.push('<Default Extension="jpg" ContentType="image/jpeg"/>')
  if (sealBytes && !/Extension="png"/.test(ct)) ctTags.push('<Default Extension="png" ContentType="image/png"/>')
  const sheets = checkedGrids({ school, test, cls, head, rows })
  sheets.forEach((s, i) => {
    const n = last + 1 + i, pics = s.pics || [], hasDrawing = !!sealBytes || pics.length > 0
    files[`xl/worksheets/sheet${n}.xml`] = sheetXml(s, hasDrawing, st.xf)
    tags.push(`<sheet name="${esc(s.name)}" sheetId="${lastId + 1 + i}" r:id="rIdC${n}"/>`)
    relTags.push(`<Relationship Id="rIdC${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)
    ctTags.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    if (!hasDrawing) return
    files[`xl/worksheets/_rels/sheet${n}.xml.rels`] = `${xh}<Relationships xmlns="${PK}"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`
    const dr = [], anchors = []
    if (sealBytes) { files['xl/media/seal.png'] = sealBytes; dr.push(`<Relationship Id="rId1" Type="${REL}/image" Target="../media/seal.png"/>`); anchors.push(seal('rId1')) }
    pics.forEach((p, k) => {
      const media = `chk${n}_${k + 1}.jpg`, rid = `rId${k + 2}`
      files[`xl/media/${media}`] = p.bytes
      dr.push(`<Relationship Id="${rid}" Type="${REL}/image" Target="../media/${media}"/>`); anchors.push(picAnchor(p, 10 + k, rid))
    })
    files[`xl/drawings/_rels/drawing${n}.xml.rels`] = `${xh}<Relationships xmlns="${PK}">${dr.join('')}</Relationships>`
    files[`xl/drawings/drawing${n}.xml`] = `${xh}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}">${anchors.join('')}</xdr:wsDr>`
    ctTags.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`)
  })
  files['xl/workbook.xml'] = wb.replace('</sheets>', `${tags.join('')}</sheets>`)
  files['xl/_rels/workbook.xml.rels'] = rels.replace('</Relationships>', `${relTags.join('')}</Relationships>`)
  const defaults = ctTags.filter((t) => t.startsWith('<Default')), overrides = ctTags.filter((t) => !t.startsWith('<Default'))
  files['[Content_Types].xml'] = ct.replace(/(<Types[^>]*>)/, `$1${defaults.join('')}`).replace('</Types>', `${overrides.join('')}</Types>`)
  return writeZip(files)
}

// sheets S3: the pictures on their own, one JPEG per sheet (rings drawn on it) in a ZIP: { "01 ARIZ, IAN JED R. - 11 of 50.jpg": bytes }.
export const checkedZipName = (test, cls, year) => fileOf(testStem(test, cls, year), 'Checked answer sheets', 'zip')
const safe = (t) => String(t).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
export function checkedImagesZip(rows) {
  const files = {}
  rows.forEach((x, i) => {
    const many = x.pics.length > 1
    for (const p of x.pics) files[`${String(i + 1).padStart(2, '0')} ${safe(learnerName(x.learner))} - ${x.rec.score ?? '–'} of ${x.rec.total ?? ''}${many ? ` - page ${p.page}` : ''}.jpg`] = p.bytes
  })
  return Object.keys(files).length ? writeZip(files) : null
}
