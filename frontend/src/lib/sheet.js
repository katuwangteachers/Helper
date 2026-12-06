// Answer sheet layout engine (s12). Pure functions: no storage, no React.
// buildSheet() turns a test into plain drawing items in millimetres (rect, circle, text, line, image),
// one list per sheet page. The Print page draws them as SVG; a PDF writer (s13) and the bubble reader (s16)
// can use the same data. `bubbles` lists where every bubble is, so the checker knows where to look.

import { bubblesOf, partRanges, partSummary, totalItems, totalPoints, itemList, romanOf, testName, setCountOf, setLettersOf, keyForSet, setsNotReady } from './tests.js'
import { headerLines } from './school.js'
import { classLabel, learnerName } from './classes.js'
import { qrMatrix, qrRuns } from './qr.js'

// ---- paper ----
export const PAPERS = [
  { value: 'a4', label: 'A4 (210 × 297 mm)', w: 210, h: 297 },
  { value: 'letter', label: 'Letter (8.5 × 11 in)', w: 215.9, h: 279.4 },
  { value: 'long', label: 'Long (8.5 × 13 in)', w: 215.9, h: 330.2 },
]
// How many sheets share a physical page (same idea as the old generator: the whole sheet is drawn once at full
// paper size, then shrunk into equal cells with a gap and a dashed cut line).
export const ARRANGEMENTS = [
  { value: 'single', label: '1 sheet per page', cols: 1, rows: 1, landscape: false },
  { value: 'side', label: '2 sheets per page, 1 × 2 landscape', cols: 2, rows: 1, landscape: true },
  { value: 'grid', label: '4 sheets per page, 2 × 2 portrait', cols: 2, rows: 2, landscape: false },
]
// Bubble size (s12c). The bubble, its row and column spacing, and the numbers and tags around it scale together,
// so the blocks refill the page by themselves. Diameter is in mm on the full-size sheet.
export const BUBBLE_BASE_D = 4.2
export const BUBBLE_SIZES = [
  { value: 0.85, label: 'Small' },
  { value: 1, label: 'Normal' },
  { value: 1.2, label: 'Large' },
  { value: 1.4, label: 'Extra large' },
]
export const bubbleDiameter = (v) => Math.round(BUBBLE_BASE_D * v * 10) / 10
export const CUT_GAP = 16 // mm between neighbouring sheets (the cut line sits in the middle)
export const DEFAULT_INSTRUCTIONS = 'Shade the circle of your answer completely. Erase any change cleanly. Do not make stray marks.'
export const MAX_COPIES = 200

export const DEFAULT_PRINT = {
  paper: 'a4', // A4 is the default
  arrange: 'single',
  bubble: 1,
  letterhead: true,
  instructions: true,
  instructionsText: DEFAULT_INSTRUCTIONS,
  parentSign: false,
  qr: true, // QR code at the top right: test, learner and page (s13)
  prefill: false, // one sheet for each learner, with the name and QR printed (s13)
}

export function cleanPrint(p) {
  const d = DEFAULT_PRINT
  const x = { ...d, ...(p || {}) }
  return {
    paper: PAPERS.some((s) => s.value === x.paper) ? x.paper : d.paper,
    // `perPage: 2` was the s12 half-sheet setting; it now means the 1 x 2 landscape page.
    arrange: ARRANGEMENTS.some((a) => a.value === (p || {}).arrange) ? p.arrange : Number((p || {}).perPage) === 2 ? 'side' : 'single',
    bubble: BUBBLE_SIZES.some((b) => b.value === Number(x.bubble)) ? Number(x.bubble) : 1,
    letterhead: x.letterhead !== false,
    instructions: x.instructions !== false,
    instructionsText: String(x.instructionsText ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || d.instructionsText,
    parentSign: !!x.parentSign,
    qr: x.qr !== false,
    prefill: !!x.prefill,
  }
}

export const paperOf = (value) => PAPERS.find((s) => s.value === value) || PAPERS[0]

export const arrangeOf = (value) => ARRANGEMENTS.find((a) => a.value === value) || ARRANGEMENTS[0]

// The sheet is always the full paper size. The physical page is the paper, turned sideways for 1 x 2.
// `s` is the shrink factor of each sheet; `cells` tells where each sheet goes on the page (mm).
export function pageGeometry(opts) {
  const o = cleanPrint(opts)
  const p = paperOf(o.paper)
  const ar = arrangeOf(o.arrange)
  const r = (n) => Math.round(n * 10000) / 10000
  const pageW = ar.landscape ? p.h : p.w
  const pageH = ar.landscape ? p.w : p.h
  const out = { arrange: ar.value, perPage: ar.cols * ar.rows, cols: ar.cols, rows: ar.rows, pageW, pageH, sheetW: p.w, sheetH: p.h, scale: 1, cells: [], cuts: [] }
  if (ar.value === 'single') { out.cells = [{ x: 0, y: 0, s: 1 }]; return out }
  const cellW = p.w + CUT_GAP, cellH = p.h + CUT_GAP
  const s = Math.min(pageW / (ar.cols * cellW), pageH / (ar.rows * cellH))
  const blockW = ar.cols * cellW * s, blockH = ar.rows * cellH * s
  const ox = (pageW - blockW) / 2, oy = (pageH - blockH) / 2
  out.scale = r(s)
  for (let row = 0; row < ar.rows; row++) for (let col = 0; col < ar.cols; col++) {
    out.cells.push({ x: r(ox + col * cellW * s + (CUT_GAP / 2) * s), y: r(oy + row * cellH * s + (CUT_GAP / 2) * s), s: r(s) })
  }
  for (let c = 1; c < ar.cols; c++) out.cuts.push({ x1: r(ox + c * cellW * s), y1: r(oy), x2: r(ox + c * cellW * s), y2: r(oy + blockH) })
  for (let w = 1; w < ar.rows; w++) out.cuts.push({ x1: r(ox), y1: r(oy + w * cellH * s), x2: r(ox + blockW), y2: r(oy + w * cellH * s) })
  return out
}

export const clampCopies = (n) => Math.max(1, Math.min(MAX_COPIES, Math.round(Number(n)) || 1))

// ---- text helpers (SVG cannot measure text, so widths are estimated) ----
const charW = (size, bold) => size * (bold ? 0.6 : 0.53)
export function fitText(text, maxW, size, bold = false) {
  const s = String(text ?? '')
  const max = Math.max(1, Math.floor(maxW / charW(size, bold)))
  return s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}
export function wrapText(text, maxW, size, maxLines = 2) {
  const max = Math.max(8, Math.floor(maxW / charW(size, false)))
  const lines = []
  let cur = ''
  for (const w of String(text ?? '').split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w
    else { lines.push(cur); cur = w }
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines)
    keep[maxLines - 1] = fitText(lines.slice(maxLines - 1).join(' '), maxW, size)
    return keep
  }
  return lines
}

// ---- layout numbers (mm) ----
const MARK = 5 // registration mark square
const MARK_AT = 6 // distance from the sheet edge
const MARGIN = 14 // content margin (keeps clear of the marks)
const BUBBLE_R = 2.1
const ROW_BASE = 6 // row pitch
const NUM_W = 8 // item number column
const GAP = 8 // smallest gap between blocks
const TAGS_H = 5.5 // tag header above each block
const PART_H = 7 // part title
const BLOCK_ITEMS = 10 // items per block (same as the key grid on the Test page)
const INK = '#111111'
const SOFT = '#555555'

const TYPE_TEXT = (p) => partSummary(p)

// Short code printed in the footer so a sheet can be matched to its test (also inside the QR code).
export const testCode = (t) => String(t?.id || '').replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase()

// ---- QR code (s13) ----
export const QR_MM = 17 // size of the QR box on the first page (the module size follows the QR version)
export const QR_LATER_MM = 14 // on the next pages of a long test
// Text inside the QR: K1 . test code . learner . page. The learner part is the learner id without its type prefix
// (empty on a blank sheet, KEY on the key sheet). The checker (s15 onward) reads it back with parseQrPayload.
export const learnerKey = (id) => String(id || '').replace(/^[a-z]+_/i, '')
// A fifth part, the set letter (A to D), is added only for a test with more than one set (s11).
// A last part, S0 to S3, says which bubble size (the place in BUBBLE_SIZES) the sheet was printed with, so the checker reads it
// at that size whatever the Print page says now. Sheets printed before this have no such part (the Print page size is used).
const bubbleCode = (bubble) => { const i = BUBBLE_SIZES.findIndex((b) => b.value === Number(bubble)); return i < 0 ? '' : `S${i}` }
export const qrPayload = (test, learner, page, isKey = false, set = '', bubble = null) => ['K1', testCode(test), isKey ? 'KEY' : learnerKey(learner?.id), page, ...(set ? [set] : []), ...(bubbleCode(bubble) ? [bubbleCode(bubble)] : [])].join('.')
export function parseQrPayload(text) {
  const m = /^K1\.([A-Z0-9]*)\.([A-Za-z0-9_-]*)\.(\d+)(?:\.([A-D]))?(?:\.S([0-9]))?$/.exec(String(text || '').trim())
  if (!m) return null
  return { test: m[1], learner: m[2] === 'KEY' ? '' : m[2], key: m[2] === 'KEY', page: Number(m[3]), set: m[4] || '', bubble: m[5] === undefined ? null : BUBBLE_SIZES[Number(m[5])]?.value ?? null }
}
// Drawing items for one QR code: dark modules merged into horizontal runs, drawn as black rects.
// They overlap by 0.02 mm so no hairline gap shows between rows in a viewer.
export function qrItems(text, x, y, size) {
  const m = qrMatrix(text, { ecc: 'M' })
  if (!m) return []
  const mod = size / m.size
  return qrRuns(m).map((r) => ({ t: 'rect', x: x + r.x * mod, y: y + r.y * mod, w: r.w * mod + 0.02, h: mod + 0.02, fill: INK, qr: true }))
}

export function marks(W, H) {
  const xs = [MARK_AT, W - MARK_AT - MARK]
  const ys = [MARK_AT, H / 2 - MARK / 2, H - MARK_AT - MARK]
  const out = []
  for (const y of ys) for (const x of xs) out.push({ t: 'rect', x, y, w: MARK, h: MARK, fill: INK, mark: true })
  return out
}

// mode 'learner': blank sheet. mode 'key': the same sheet with the key answers filled in.
// `set`: the set letter of this sheet (A to D). Only used when the test has more than one set; it is printed in a box
// at the top left and goes into the QR code. Sets share one bubble sheet; only the key sheet differs.
export function buildSheet({ school = {}, test, cls = null, opts, mode = 'learner', learner = null, set = '', licensee = '' }) {
  if (test?.customSheet?.bubbles?.length && test.customSheet.image) return customSheetPage(test, mode, set) // s40: a sheet imported from another app
  const o = cleanPrint(opts)
  const { sheetW: W, sheetH: H } = pageGeometry(o)
  const left = MARGIN, right = W - MARGIN, cw = right - left
  const isKey = mode === 'key'
  const qrOn = o.qr
  const who = learner && !isKey ? learner : null // { id, name } of the learner whose sheet this is
  const L = setCountOf(test) > 1 ? (setLettersOf(test).includes(set) ? set : 'A') : '' // '' = a test with one set
  const { key, special } = keyForSet(test, L || 'A')
  const pages = []
  const k = 1
  const bz = o.bubble // bubble size factor
  const ROW = ROW_BASE * bz
  const R = BUBBLE_R * bz
  const NUMW = NUM_W * (0.5 + 0.5 * bz)
  const TAGSH = TAGS_H * (0.6 + 0.4 * bz)
  const numFont = 3 * (0.7 + 0.3 * bz), tagFont = 2.9 * (0.7 + 0.3 * bz)

  const bottom = H - MARGIN - (o.parentSign ? 11 : 0)
  let page = null, y = 0

  const add = (el) => page.els.push(el)
  const text = (x, yy, s, size, extra = {}) => add({ t: 'text', x, y: yy, text: s, size, fill: INK, ...extra })

  function newPage() {
    page = { n: pages.length + 1, els: [...marks(W, H)], bubbles: [] }
    pages.push(page)
    y = MARGIN - 2
    if (pages.length === 1) firstHeader()
    else laterHeader()
  }

  const drawQr = (x, yy, size) => { for (const e of qrItems(qrPayload(test, who, page.n, isKey, L, bz), x, yy, size)) add(e) }

  function firstHeader() {
    const hl = headerLines(school)
    const hasLetter = o.letterhead && (hl.name || school.logo)
    const topY = y
    if (hasLetter) {
      const logo = 13
      if (school.logo) add({ t: 'image', x: left, y: y, w: logo, h: logo, href: school.logo })
      if (qrOn) drawQr(right - QR_MM, topY, QR_MM)
      const cx = W / 2
      let ty = y + 4
      const side = Math.max(school.logo ? logo : 0, qrOn ? QR_MM : 0)
      const avail = cw - (side ? 2 * (side + 3) : 0)
      if (hl.name) { text(cx, ty, fitText(hl.name, avail, 4.2 * k, true), 4.2 * k, { anchor: 'middle', bold: true }); ty += 4.2 }
      for (const line of [hl.place, hl.address]) {
        if (line) { text(cx, ty, fitText(line, avail, 2.9 * k), 2.9 * k, { anchor: 'middle', fill: SOFT }); ty += 3.5 }
      }
      y += Math.max(school.logo ? logo : 0, qrOn ? QR_MM : 0, ty - y) + 2
      add({ t: 'line', x1: left, y1: y, x2: right, y2: y, sw: 0.3, stroke: INK })
      y += 5
    }

    // title and subtitle (narrower when the QR sits beside them because the school name is off)
    const narrow = qrOn && !hasLetter
    if (narrow) drawQr(right - QR_MM, topY, QR_MM)
    const SET_W = 15
    if (L) { // set box at the top left, beside the title
      add({ t: 'rect', x: left, y: y - 1, w: SET_W, h: 11.5, stroke: INK, sw: 0.5, fill: 'none' })
      text(left + SET_W / 2, y + 2.3, 'SET', 2.4 * k, { anchor: 'middle', bold: true, fill: SOFT })
      text(left + SET_W / 2, y + 8.6, L, 7 * k, { anchor: 'middle', bold: true })
    }
    const side = Math.max(narrow ? QR_MM : 0, L ? SET_W : 0)
    const tw = side ? cw - 2 * (side + 3) : cw
    const title = isKey ? `${testName(test)} (answer key${L ? `, Set ${L}` : ''})` : testName(test)
    text(W / 2, y + 3.5, fitText(title, tw, 4.8 * k, true), 4.8 * k, { anchor: 'middle', bold: true })
    y += 6.5
    y += 3 // no subtitle line under the title (removed on request)
    if (narrow) y = Math.max(y, topY + QR_MM + 3)

    // learner fields
    const scoreW = isKey ? 0 : 34
    const fieldsW = cw - (isKey ? 0 : scoreW + 6)
    const rowH = 8.5
    const row = (label, x, w, yy, value = '', bold = false) => {
      text(x, yy, label, 3.2 * k, { bold: true })
      const lx = x + label.length * 2.0 * k + 2
      add({ t: 'line', x1: lx, y1: yy + 0.8, x2: x + w, y2: yy + 0.8, sw: 0.25, stroke: INK })
      if (value) text(lx + 1.5, yy - 0.4, fitText(value, x + w - lx - 2, 3.2 * k, bold), 3.2 * k, { bold })
    }
    row('Name:', left, fieldsW, y + 5, isKey ? `ANSWER KEY${L ? ` · SET ${L}` : ''}` : who?.name || '', isKey || !!who)
    const secW = (fieldsW - 6) * 0.62
    row('Section:', left, secW, y + 5 + rowH, cls && !isKey ? classLabel(cls) : '')
    row('Date:', left + secW + 6, fieldsW - secW - 6, y + 5 + rowH)
    if (!isKey) {
      const bx = right - scoreW, by = y - 0.5
      add({ t: 'rect', x: bx, y: by, w: scoreW, h: rowH * 2 + 1, stroke: INK, sw: 0.4, fill: 'none' })
      text(bx + 2, by + 4, 'SCORE', 2.6 * k, { bold: true, fill: SOFT })
      text(bx + scoreW - 2.5, by + rowH * 2 - 1, `/ ${totalPoints(test)}`, 4.6 * k, { anchor: 'end', bold: true })
    }
    y += rowH * 2 + 5

    // instructions
    if (isKey) {
      text(left, y + 2.4, fitText('For the teacher only. Do not give this sheet to learners.', cw, 3 * k, true), 3 * k, { bold: true, fill: '#C8553D' })
      y += 6
    } else if (o.instructions) {
      for (const line of wrapText(o.instructionsText, cw, 2.9 * k, 2)) {
        text(left, y + 2.3, line, 2.9 * k, { italic: true, fill: SOFT })
        y += 3.6
      }
      y += 2.4
    }
  }

  function laterHeader() {
    const title = `${isKey ? 'Answer key: ' : ''}${testName(test)}${L ? ` · Set ${L}` : ''} (page ${page.n})`
    const edge = qrOn ? right - QR_LATER_MM - 3 : right
    text(left, y + 4, fitText(title, cw * 0.6 - (qrOn ? 8 : 0), 3.6 * k, true), 3.6 * k, { bold: true })
    if (qrOn) drawQr(right - QR_LATER_MM, y - 1, QR_LATER_MM)
    if (!isKey) {
      const x = left + cw * 0.62 - (qrOn ? 8 : 0)
      text(x, y + 4, 'Name:', 3 * k, { bold: true })
      add({ t: 'line', x1: x + 9 * k, y1: y + 4.8, x2: edge, y2: y + 4.8, sw: 0.25, stroke: INK })
      if (who) text(x + 9 * k + 1.5, y + 3.6, fitText(who.name, edge - x - 9 * k - 2, 3 * k, true), 3 * k, { bold: true })
    }
    y += qrOn ? QR_LATER_MM + 3 : 12
  }

  newPage()

  // ---- bubble blocks, one set per part ----
  const ranges = partRanges(test)
  const many = test.parts.length > 1
  const items = itemList(test)
  test.parts.forEach((part, pi) => {
    const tags = bubblesOf(part)
    const pitch = (tags.length >= 8 ? 5.6 : 6.2) * bz
    const blockW = NUMW + tags.length * pitch
    const perRow = Math.max(1, Math.floor((cw + GAP) / (blockW + GAP)))
    const first = ranges[pi].from
    const chunks = []
    for (let a = 0; a < Number(part.count); a += BLOCK_ITEMS) chunks.push({ from: first + a, n: Math.min(BLOCK_ITEMS, Number(part.count) - a) })
    const cols = Math.min(perRow, chunks.length)
    const gapX = cols > 1 ? Math.min(16, (cw - cols * blockW) / (cols - 1)) : 0
    const startX = left + (cw - (cols * blockW + (cols - 1) * gapX)) / 2

    const pts = Number(part.points) || 1
    const title = `${many ? `Part ${romanOf(pi)}. ` : ''}${TYPE_TEXT(part)}  ·  Items ${ranges[pi].text}  ·  ${pts} point${pts === 1 ? '' : 's'} each`
    const note = part.type === 'pool' ? `Shade the ${part.tagStyle === 'numbers' ? 'number' : 'letter'} of the word from the pool.` : ''
    const drawTitle = (cont) => {
      text(left, y + 4.2, fitText(title + (cont ? '  (continued)' : ''), cw, 3.4 * k, true), 3.4 * k, { bold: true })
      if (note && !cont) text(right, y + 4.2, fitText(note, cw * 0.5, 2.7 * k), 2.7 * k, { anchor: 'end', fill: SOFT, italic: true })
      y += PART_H
    }

    let titledOn = null // the page where this part's title was last drawn
    for (let r = 0; r < chunks.length; r += perRow) {
      const rowChunks = chunks.slice(r, r + perRow)
      const rows = Math.max(...rowChunks.map((c) => c.n))
      const rowH = TAGSH + rows * ROW + 3
      const need = rowH + (titledOn === page ? 0 : PART_H)
      if (y + need > bottom && y > MARGIN + 14) newPage()
      if (titledOn !== page) { drawTitle(titledOn !== null); titledOn = page }

      rowChunks.forEach((c, ci) => {
        const x0 = startX + ci * (blockW + gapX)
        // tags once above the block
        tags.forEach((tg, j) => text(x0 + NUMW + (j + 0.5) * pitch, y + TAGSH - 2.1, tg, tagFont, { anchor: 'middle', bold: true, fill: SOFT }))
        for (let i = 0; i < c.n; i++) {
          const n = c.from + i
          const cy = y + TAGSH + i * ROW + ROW / 2
          const sp = special[n]
          text(x0 + NUMW - 2, cy + numFont * 0.36, String(n), numFont, { anchor: 'end', fill: sp === 'void' ? '#999999' : INK })
          tags.forEach((tg, j) => {
            const cx = x0 + NUMW + (j + 0.5) * pitch
            const filled = isKey && !sp && key[n - 1] === tg
            add({ t: 'circle', x: cx, y: cy, r: R, stroke: sp === 'void' ? '#999999' : INK, sw: 0.3, fill: filled ? INK : 'none' })
            page.bubbles.push({ n, tag: tg, x: cx, y: cy, r: R })
          })
          if (isKey && sp) text(x0 + NUMW + tags.length * pitch - 0.5, cy + 0.9, sp, 2.2 * k, { anchor: 'end', fill: SOFT, italic: true })
        }
      })
      y += rowH
    }
    y += 2
  })

  // ---- footer on every page, signature line on the last ----
  const code = testCode(test)
  pages.forEach((pg) => {
    const label = ['Katuwang · Teacher’s Companion', code, L ? `Set ${L}` : '', pages.length > 1 ? `page ${pg.n} of ${pages.length}` : ''].filter(Boolean).join('  ·  ')
    pg.els.push({ t: 'text', x: W / 2, y: H - 8.2, text: label, size: 2.3, anchor: 'middle', fill: '#888888' })
    // devlock S6: the name on the license, one small line under the footer (a shared code points back to the buyer)
    const who = String(licensee || '').trim()
    if (who) pg.els.push({ t: 'text', x: W / 2, y: H - 5.4, text: fitText(`Licensed to: ${who}`, W - 2 * MARGIN, 2.1), size: 2.1, anchor: 'middle', fill: '#888888' })
  })
  if (o.parentSign && !isKey) {
    const last = pages[pages.length - 1]
    const yy = H - MARGIN - 4
    last.els.push({ t: 'text', x: left, y: yy, text: "Parent or guardian's signature:", size: 2.9 * k, bold: true, fill: INK })
    const lx = left + 47 * k
    last.els.push({ t: 'line', x1: lx, y1: yy + 0.8, x2: right - 30, y2: yy + 0.8, sw: 0.25, stroke: INK })
    last.els.push({ t: 'text', x: right - 28, y: yy, text: 'Date:', size: 2.9 * k, bold: true, fill: INK })
    last.els.push({ t: 'line', x1: right - 19, y1: yy + 0.8, x2: right, y2: yy + 0.8, sw: 0.25, stroke: INK })
  }

  return { w: W, h: H, mode, items: items.length, pages, learner: who?.id || '' }
}

// s40: the imported page as one picture. The paper, the bubbles and (for the key sheet) the shaded answers come from `test.customSheet`
// (lib/importSheet.js). It has no QR code and no name: the Check page asks whose paper it is.
function customSheetPage(test, mode, set) {
  const cs = test.customSheet, P = paperOf(cs.paper)
  const els = [{ t: 'image', x: 0, y: 0, w: P.w, h: P.h, href: cs.image }]
  if (mode === 'key') {
    const { key, special } = keyForSet(test, set || 'A')
    for (const b of cs.bubbles) if (!special[b.n] && key[b.n - 1] === b.tag) els.push({ t: 'circle', x: b.x, y: b.y, r: b.r, stroke: INK, sw: 0.3, fill: INK })
  }
  return { w: P.w, h: P.h, mode, items: itemList(test).length, pages: [{ n: 1, els, bubbles: cs.bubbles }], learner: '' }
}

// Several sheets in one go: `people` (learners) gives one sheet each with the name and QR printed, then `extra` blank
// sheets (QR of the test only); without `people` it is `copies` of one blank sheet. `layout` holds every distinct page
// (so the PDF writer stores each once) and `seq` is the order they print in.
// `letters` (s11): the sets to hand out, one after the other: learner 1 gets the first, learner 2 the next, and so on
// (blank copies and extra sheets follow the same turn). The key sheet makes one sheet for every letter. [''] = one set.
export function buildBatch({ school = {}, test, cls = null, opts, mode = 'learner', copies = 1, people = null, extra = 0, letters = [''], licensee = '' }) {
  const sets = letters.length ? letters : ['']
  const made = new Map()
  const mk = (learner, set = '') => buildSheet({ school, test, cls, opts, mode, learner, set, licensee })
  const seq = [], pages = [], added = new Set()
  let first = null
  const take = (sheet, times = 1) => {
    first = first || sheet
    if (!added.has(sheet)) { added.add(sheet); for (const pg of sheet.pages) pages.push(pg) }
    for (let i = 0; i < times; i++) for (const pg of sheet.pages) seq.push(pg)
  }
  const blank = (set) => { if (!made.has(set)) made.set(set, mk(null, set)); return made.get(set) }
  let sheets = 0
  if (mode === 'key') { for (const set of sets) take(blank(set)); sheets = sets.length } else if (people) {
    people.forEach((p, i) => take(mk({ id: p.id, name: learnerName(p) }, sets[i % sets.length])))
    for (let e = 0; e < Math.max(0, extra); e++) take(blank(sets[(people.length + e) % sets.length]))
    sheets = people.length + Math.max(0, extra)
    if (!first) { take(blank(sets[0])); sheets = 1 }
  } else { for (let c = 0; c < copies; c++) take(blank(sets[c % sets.length])); sheets = copies }
  return { layout: { w: first.w, h: first.h, mode, items: first.items, pages }, seq, sheets, pagesPerSheet: first.pages.length, letters: sets }
}

// Chop a sequence of sheet pages into physical pages of `perPage` sheets.
export function chunkPages(seq, perPage) {
  const out = []
  for (let i = 0; i < seq.length; i += perPage) out.push(seq.slice(i, i + perPage))
  return out
}

// Lay copies of a sheet out on physical pages: one or two sheets per page.
export function physicalPages(layout, copies, perPage) {
  const seq = []
  for (let c = 0; c < copies; c++) for (const pg of layout.pages) seq.push(pg)
  const out = []
  for (let i = 0; i < seq.length; i += perPage) out.push(seq.slice(i, i + perPage))
  return out
}

// Plain-words reason the test cannot be printed yet, or ''.
// `letters` are the sets about to be printed (s11): a set whose parts were not shuffled yet cannot be printed.
export function printError(test, letters = []) {
  if (!test) return 'Choose or build a test first.'
  if (!test.parts?.length || !totalItems(test)) return 'This test has no items yet.'
  const bad = setsNotReady(test, letters.filter(Boolean))
  if (bad.length) return `Set ${bad.join(', ')} needs a new shuffle. Open Test, go to Sets and press Shuffle again.`
  return ''
}
