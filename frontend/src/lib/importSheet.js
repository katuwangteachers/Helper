// Import an answer sheet made in another app (s40). Pure functions on pixels: no React, no storage, no packages.
//
//   analyseImport(gray, test)  finds every bubble on a blank sheet, groups them into items and numbers them.
//   stampPage(gray, paper)     makes a copy of the page with Katuwang's six black boxes added (for printing).
//   customFrom(...)            the small record saved on the test (`test.customSheet`): bubbles in mm, paper, image.
//   boxFrame(gray, own)        the Katuwang black boxes a page already has: where they are and how they line the page up with the sheet (mm).
//   scanByBoxes(img, custom)   reads a photo or scan of a page whose boxes were set (kind 'boxes'), turned the right way up.
//   scanByLattice(img, custom) reads a photo or scan of a page WITHOUT any boxes by lining its bubbles up with the
//                              bubbles of the imported sheet (the "no boxes needed" mode).
//
// Everything is in millimetres on the paper once the sheet is placed, same as sheet.js `bubbles`, so read.js and the
// Check page need no change to read the result.
import { PAPERS, marks, paperOf } from './sheet.js'
import { shrink, darkMask, components, homography, applyH, invert3, warpGray, toGray, scanSheet, rotate180, turnH, markCenters, paperQuad, PX_MM } from './scan.js'
import { bubblesOf, itemList, totalItems, resizeParts, emptyPart, MAX_ITEMS } from './tests.js'

const MARGIN = 14 // same content margin as sheet.js: the boxes sit outside it
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1] }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// ---------------------------------------------------------------- 1. finding bubbles

function dilate(bin, w, h) {
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    if (bin[i] || (x > 0 && bin[i - 1]) || (x < w - 1 && bin[i + 1]) || (y > 0 && bin[i - w]) || (y < h - 1 && bin[i + w])) out[i] = 1
  }
  return out
}

// A local-contrast mask like scan.js darkMask, but with settings: a pixel is dark when it is `ratio` darker than the average around it
// (and at least `diff` grey levels darker). The loose setting keeps thin, blurred rings that a phone photo makes pale.
function maskWith(g, ratio, diff, hard) {
  const { data, width: w, height: h } = g
  const k = Math.max(25, (Math.round(Math.min(w, h) / 20) | 1)), r = k >> 1
  const I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) { row += data[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row }
  }
  const bin = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0))
      const v = data[y * w + x]
      if (v < mean * ratio && mean - v > diff && v < hard) bin[y * w + x] = 1
    }
  }
  return bin
}

// Round things of one common size, tried with a strict and then a loose mask; the try that gives the better grid wins.
// Returns { circles: [{ x, y, r, filled }], r } in picture pixels.
export function findCircles(gray, maxSide = 2600) {
  const s = shrink(gray, maxSide)
  let best = { circles: [], r: 0, grid: false }
  for (const [ratio, diff, hard] of [[0.82, 0, 150], [0.9, 10, 200], [0.95, 6, 225]]) {
    const got = circlesFrom(s, maskWith(s, ratio, diff, hard))
    const plausible = (x) => (2 * x.r) / Math.max(gray.width, gray.height) >= 0.008 // a bubble is at least ~0.8% of the long side (a letter inside it is smaller)
    const score = (x) => (x.grid ? x.circles.length : x.circles.length * 0.2) * (plausible(x) ? 1 : 0.1) // a try that forms a grid beats one that only has many blobs
    if (score(got) > score(best)) best = got
    if (best.grid && best.circles.length >= 24 && ratio === 0.82 && plausible(best)) break // the strict mask already found a full sheet
  }
  return { circles: best.circles, r: best.r }
}

function circlesFrom(s, mask) {
  const w = s.width, h = s.height
  const grown = dilate(mask, w, h)
  const comps = components(grown, w, h)
  // squares (corner boxes) fill the corners of their frame, round things do not
  const cornerFill = (c) => {
    const q = Math.max(2, Math.round(Math.min(c.w, c.h) * 0.2)); let on = 0, all = 0
    for (const [ox, oy] of [[0, 0], [c.w - q, 0], [0, c.h - q], [c.w - q, c.h - q]]) for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) { all++; if (grown[(c.y0 + oy + y) * w + c.x0 + ox + x]) on++ }
    return on / all
  }
  const round = comps.filter((c) => c.w >= 7 && c.h >= 7 && c.w / c.h > 0.8 && c.w / c.h < 1.25 && c.area / (c.w * c.h) > 0.2 && c.area / (c.w * c.h) < 0.97 && cornerFill(c) < 0.45)
  if (round.length < 6) return { circles: [], r: 0, grid: false }
  // the common size: the width that most blobs share (within 12%)
  let best = null
  for (const c of round) {
    const n = round.filter((d) => Math.abs(d.w - c.w) <= 0.12 * c.w).length
    if (!best || n > best.n) best = { n, w: c.w }
  }
  const keep = round.filter((d) => Math.abs(d.w - best.w) <= 0.14 * best.w && Math.abs(d.h - best.w) <= 0.14 * best.w)
  const r = median(keep.map((c) => (c.w + c.h) / 4 - 1)) * s.f // minus the 1 px the mask was grown by
  let circles = keep.map((c) => ({ x: c.cx * s.f, y: c.cy * s.f, r, filled: c.area / (c.w * c.h) > 0.62 }))
  const g = gridOnly(circles, r)
  return { circles: g.list, r, grid: g.grid }
}

// Keep only what sits in the grid of the sheet. Strays (corner marks, logos, stains) have no bubble near them. A line of round letters
// in a heading has neighbours side by side but nothing above or below, so a real bubble must also have another one in its column
// (or, on a sheet whose choices run downward, in its row). Skipped when the page is too small to tell.
function gridOnly(circles, r) {
  const loose = { list: circles, grid: false }
  if (circles.length < 12) return loose
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  const nn = circles.map((c, i) => { let d = Infinity; for (let j = 0; j < circles.length; j++) if (j !== i) d = Math.min(d, near(c, circles[j])); return d })
  const limit = Math.max(median(nn) * 1.9, r * 6)
  const kept = circles.filter((_, i) => nn[i] <= limit)
  if (kept.length < 8) return loose
  // distance to the next circle straight above or below, and to the next one beside it
  const reach = (c, dx) => { let d = Infinity; for (const o of kept) if (o !== c) { const a = dx ? Math.abs(o.y - c.y) : Math.abs(o.x - c.x), b = dx ? Math.abs(o.x - c.x) : Math.abs(o.y - c.y); if (a < r && b > 1.2 * r) d = Math.min(d, b) } return d }
  const vert = kept.map((c) => reach(c, false)), horz = kept.map((c) => reach(c, true))
  const lim = (d) => Math.max(median(d.filter(Number.isFinite)) * 1.7, r * 4)
  const lv = lim(vert), lh = lim(horz)
  const inGrid = kept.filter((_, i) => vert[i] <= lv && horz[i] <= lh)
  return inGrid.length >= 8 && inGrid.length >= 0.5 * kept.length ? { list: inGrid, grid: true } : { list: kept, grid: false }
}

// ---------------------------------------------------------------- 2. rows, items, bands, numbers

// Tilt-tolerant grouping (the idea of the reference grid reader): nothing here compares a bubble with an absolute row height, only
// with its neighbours, so a photo that is turned or leaning by a few degrees is read like a straight scan.
//   1. an item = bubbles that chain left to right, one bubble spacing apart (one missing bubble is bridged), at about the same height as their neighbour
//   2. a column = items whose x ranges overlap (neighbour to neighbour, so the lean does not matter)
//   3. a band = columns that share the same stretch of the page (a part of the test); a big gap down a column starts a new band
function chainItems(pts, r) {
  const d = 2 * r, n = pts.length
  if (!n) return { items: [], pitch: 0 }
  const rightOf = (a) => {
    let best = null
    for (const b of pts) { const dx = b.x - a.x; if (dx > d * 0.5 && Math.abs(b.y - a.y) < d * 0.6 && (!best || dx < best.x - a.x)) best = b }
    return best
  }
  const next = pts.map(rightOf)
  const gaps = next.map((b, i) => (b ? b.x - pts[i].x : 0)).filter((g) => g > 0)
  if (!gaps.length) return { items: [], pitch: 0 }
  const pitch = median(gaps)
  const parent = pts.map((_, i) => i)
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
  next.forEach((b, i) => { if (b && b.x - pts[i].x <= 2.2 * pitch) parent[find(pts.indexOf(b))] = find(i) })
  const groups = new Map()
  pts.forEach((p, i) => { const k = find(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p) })
  const items = [...groups.values()].map((bs) => {
    bs.sort((a, c) => a.x - c.x)
    return { bubbles: bs, x0: bs[0].x, x1: bs[bs.length - 1].x, y: bs.reduce((t, q) => t + q.y, 0) / bs.length }
  })
  return { items, pitch }
}

// Items -> columns (x ranges overlap) -> pieces of columns (split at a big vertical gap) -> bands (pieces that share a stretch of the page).
function layoutOf(pts, r) {
  const { items, pitch } = chainItems(pts, r)
  if (!items.length) return { bands: [], pitch: 0, items }
  const d = 2 * r, pad = pitch * 0.5
  const parent = items.map((_, i) => i)
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j]
    if (Math.abs(A.y - B.y) > d * 0.6 && Math.min(A.x1, B.x1) + pad >= Math.max(A.x0, B.x0) - pad) parent[find(j)] = find(i)
  }
  const cols = new Map()
  items.forEach((it, i) => { const k = find(i); if (!cols.has(k)) cols.set(k, []); cols.get(k).push(it) })
  const lists = [...cols.values()].map((list) => list.sort((a, c) => a.y - c.y))
  const rowPitch = median(lists.flatMap((l) => l.slice(1).map((it, i) => it.y - l[i].y)).filter((v) => v > d * 0.6)) || d * 3
  const pieces = []
  for (const l of lists) {
    let cur = [l[0]]
    for (let i = 1; i < l.length; i++) { if (l[i].y - l[i - 1].y > 2.4 * rowPitch) { pieces.push(cur); cur = [] } cur.push(l[i]) }
    pieces.push(cur)
  }
  // The slot of every bubble (0 = A, 1 = B ...): where it sits against the fullest item of its column piece, leaning with the page, so a
  // missing bubble leaves a gap instead of moving the letters after it.
  for (const list of pieces) {
    const most = Math.max(...list.map((it) => it.bubbles.length))
    const full = list.filter((it) => it.bubbles.length === most)
    const ref = full[full.length >> 1]
    let slope = 0
    if (full.length >= 3) {
      const my = full.reduce((t, it) => t + it.y, 0) / full.length, mx = full.reduce((t, it) => t + it.x0, 0) / full.length
      let num = 0, den = 0
      for (const it of full) { num += (it.y - my) * (it.x0 - mx); den += (it.y - my) ** 2 }
      slope = den > 0 ? num / den : 0
    }
    for (const it of list) {
      const shift = slope * (it.y - ref.y)
      const slots = it.bubbles.map((b) => Math.max(0, Math.round((b.x - shift - ref.x0) / pitch)))
      const clean = new Set(slots).size === slots.length // two bubbles on one slot: the item does not fit, count them in order
      it.bubbles = it.bubbles.map((b, i) => ({ ...b, slot: clean ? slots[i] : i }))
    }
  }
  const info = pieces.map((list) => ({ list, top: list[0].y, bottom: list[list.length - 1].y, x: median(list.map((it) => it.x0)) })).sort((a, c) => a.top - c.top)
  const bands = []
  for (const pc of info) {
    const b = bands[bands.length - 1]
    if (b && pc.top < b.bottom - 0.5 * rowPitch) { b.pieces.push(pc); b.bottom = Math.max(b.bottom, pc.bottom) } else bands.push({ pieces: [pc], bottom: pc.bottom })
  }
  bands.forEach((b) => b.pieces.sort((p, q) => p.x - q.x))
  return { bands, pitch, items }
}

// Number the items band by band: `down` = down the first column, then the next (the usual way), `across` = row by row.
// `start` = the number of the first item.
export function numberItems(pts, r, { order = 'down', start = 1 } = {}) {
  const { bands, pitch } = layoutOf(pts, r)
  if (!bands.length) return { items: [], bands: 0, pitch: 0 }
  const out = []
  let n = start
  for (const b of bands) {
    let list
    if (order === 'across') {
      list = []
      const most = Math.max(...b.pieces.map((p) => p.list.length))
      for (let i = 0; i < most; i++) for (const p of b.pieces) if (p.list[i]) list.push(p.list[i])
    } else list = b.pieces.flatMap((p) => p.list)
    for (const it of list) out.push({ n: n++, y: it.y, bubbles: it.bubbles })
  }
  return { items: out, bands: bands.length, pitch }
}

// Sheets with the choices going DOWN (A, B, C, D under each other, items side by side): swap x and y, read, swap back.
const swapXY = (p) => ({ ...p, x: p.y, y: p.x })
function goesDown(pts, r) {
  const a = chainItems(pts, r).items, b = chainItems(pts.map(swapXY), r).items
  const mode = (items) => median(items.map((it) => it.bubbles.length))
  return a.length && b.length && mode(a) === 1 && mode(b) >= 2
}

// ---------------------------------------------------------------- 3. fit the items to the test

// `items` = [{ n, bubbles: [{ x, y }] }] in mm. The test says how many bubbles each item needs (A-D, T/F, pool).
// Returns { bubbles: [{ n, tag, x, y, r }], issues: [plain words] }.
export function fitToTest(items, test, rMm) {
  const need = itemList(test)
  const issues = []
  const bubbles = []
  const short = []
  for (const it of items) {
    const info = need[it.n - 1]
    if (!info) continue
    const tags = bubblesOf(info.part)
    if (it.bubbles.length < tags.length) short.push(it.n)
    tags.forEach((tag, j) => { const b = it.bubbles.some((q) => q.slot !== undefined) ? it.bubbles.find((q) => q.slot === j) : it.bubbles[j]; if (b) bubbles.push({ n: it.n, tag, x: round2(b.x), y: round2(b.y), r: round2(rMm) }) })
  }
  const have = new Set(bubbles.map((b) => b.n))
  const missing = need.filter((i) => !have.has(i.n)).map((i) => i.n)
  const extra = items.filter((it) => it.n > need.length).length
  if (missing.length) issues.push(`The sheet has ${have.size} of the ${need.length} items of this test. Missing: ${listText(missing)}.`)
  if (short.length) issues.push(`Items ${listText(short)} have fewer bubbles than the test needs (for example A to D). Those bubbles cannot be read.`)
  if (extra) issues.push(`The sheet has ${extra} more item${extra === 1 ? '' : 's'} than this test. They are ignored.`)
  return { bubbles, issues, missing, short, extra }
}
const round2 = (n) => Math.round(n * 100) / 100
const listText = (a) => (a.length > 8 ? `${a.slice(0, 8).join(', ')} and ${a.length - 8} more` : a.join(', '))

// ---------------------------------------------------------------- 4. the page and the boxes

const nearPaper = (w, h) => {
  const asp = Math.min(w, h) / Math.max(w, h)
  const hit = PAPERS.map((p) => ({ p, e: Math.abs(asp - p.w / p.h) / (p.w / p.h) })).sort((a, b) => a.e - b.e)[0]
  return hit.e <= 0.04 ? hit.p : null
}

// Where the printed part of the page is (picture pixels): the box around everything that is not paper white.
export function contentBox(g) {
  const { data, width: w, height: h } = g
  const hist = new Array(256).fill(0)
  for (let i = 0; i < data.length; i += 7) hist[data[i]]++
  let acc = 0, level = 255
  const total = hist.reduce((a, b) => a + b, 0)
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= 0.9 * total) { level = v; break } }
  const thr = level * 0.75
  const cols = new Uint32Array(w), rowsC = new Uint32Array(h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[y * w + x] < thr) { cols[x]++; rowsC[y]++ }
  const first = (a, n) => { for (let i = Math.floor(n * 0.004); i < n; i++) if (a[i] >= 3) return i; return 0 }
  const last = (a, n) => { for (let i = n - 1 - Math.floor(n * 0.004); i >= 0; i--) if (a[i] >= 3) return i; return n - 1 }
  const x0 = first(cols, w), x1 = last(cols, w), y0 = first(rowsC, h), y1 = last(rowsC, h)
  return { x0, y0, x1, y1, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) }
}

// Put the page on a Katuwang sheet: the printed part is moved into the safe area (it is only made smaller when it has to be)
// and the six black boxes are added in the margins. Returns { raster (grey, `pxmm` pixels per mm), H (picture px -> mm), k (mm per
// picture px), shrunk (share of the original size that is kept, 1 = same size) }.
export function stampPage(gray, paperKey = 'a4', { pxmm = 8 } = {}) {
  const P = paperOf(paperKey), W = P.w, H = P.h
  const box = contentBox(gray)
  const hit = nearPaper(gray.width, gray.height)
  const natural = hit ? hit.w / Math.min(gray.width, gray.height) : null // mm per px if the page is a normal paper
  const fit = Math.min((W - 2 * MARGIN) / box.w, (H - 2 * MARGIN) / box.h)
  const k = natural ? Math.min(natural, fit) : fit
  const cw = box.w * k, ch = box.h * k
  const ox = (W - cw) / 2, oy = MARGIN // top aligned inside the margin
  const Hm = [k, 0, ox - box.x0 * k, 0, k, oy - box.y0 * k, 0, 0, 1]
  const raster = warpGray(gray, Hm, W, H, pxmm)
  for (const m of marks(W, H)) {
    const xa = Math.round(m.x * pxmm), xb = Math.round((m.x + m.w) * pxmm), ya = Math.round(m.y * pxmm), yb = Math.round((m.y + m.h) * pxmm)
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) raster.data[y * raster.width + x] = 0
  }
  return { raster, H: Hm, k, paper: P.value, shrunk: natural ? Math.min(1, k / natural) : null }
}


// The black boxes a page already has. `own` is scanSheet() of the picture. Returns { H (picture px -> mm, the sheet the right way up),
// paper, found (of 6), marks: [{ x, y, found }] (picture px, where each box is or should be), size (a box's side in picture px) } or null.
// A picture with a QR code knows which way is up. Without one the boxes cannot tell (they look the same turned half a turn), so the
// picture is taken as the teacher sees it: its top edge is the top of the sheet.
export function boxFrame(gray, own) {
  if (!own?.ok || !own.H || own.found < 4) return null
  const P = paperOf(own.paper)
  let H = own.H
  if (own.upsideDown === 'unknown') {
    const top = applyH(H, gray.width / 2, 0), bottom = applyH(H, gray.width / 2, gray.height)
    const dx = bottom[0] - top[0], dy = bottom[1] - top[1]
    if (Math.abs(dy) >= Math.abs(dx) && dy < 0) H = turnH(H, P.w, P.h)
  }
  const inv = invert3(H), k = Math.hypot(H[0], H[3])
  const marks = markCenters(P.w, P.h).map(([x, y], i) => { const [px, py] = applyH(inv, x, y); return { x: px, y: py, found: own.marks?.[i]?.found !== false } })
  return { H, paper: P.value, found: own.found, marks, size: 5 / k }
}

// The page straightened onto the sheet by its own boxes, `pxmm` pixels per mm. The boxes land where Katuwang prints them.
export function boxedPage(gray, frame, { pxmm = 8 } = {}) {
  const P = paperOf(frame.paper)
  return { raster: warpGray(gray, frame.H, P.w, P.h, pxmm), H: frame.H, paper: P.value }
}

// ---------------------------------------------------------------- 5. the whole analysis

// gray: the page as { data, width, height, gray: true } (render a PDF page or open the picture first). test: the test it is for.
// Returns { ok, reason, circles, rPx, order, items (numbered, in picture px), mode, paper, flags }.
//   ownSheet: true when the page already carries Katuwang's boxes (and maybe QR). It is analysed like any other page (mode stays 'plain').
//   boxes: for such a page, boxFrame() of it, so the boxes can be set as they are (kind 'boxes'); null when there are none.
//   mode 'plain': no boxes. Use stampPage() to add them, or scanByLattice() to read it as it is.
export function analyseImport(gray, test, { order = 'down', start = 1, papers } = {}) {
  const flags = []
  const own = scanSheet(gray, { papers })
  // A sheet printed from this app can still be imported (a PDF or photo of it, or a copy of the same sheet): it is no longer refused.
  const ownSheet = !!(own.ok && own.found >= 4) // the printed black boxes are enough: a photo often cannot read the QR code
  const boxes = ownSheet ? boxFrame(gray, own) : null // where the boxes are: they line the page up, so no bubble matching is needed
  if (ownSheet) flags.push(own.qr ? 'This page already has Katuwang boxes and a QR code. It looks like a sheet printed from this app. The boxes were found and can be used to read it.' : 'This page already has the Katuwang black boxes, so no new boxes are added. The boxes were found and can be used to read it.')
  if (boxes && boxes.found < 6) flags.push(`Only ${boxes.found} of the 6 black boxes were found. The missing ones were worked out from the others. Check them in the preview.`)
  const { circles, r } = findCircles(gray)
  if (circles.length < 8) return { ok: false, reason: 'No bubbles were found. Use a clear picture of the blank sheet, with the whole page and dark outlines on the bubbles.', circles }
  const down = goesDown(circles, r)
  const pts = down ? circles.map(swapXY) : circles
  const num = numberItems(pts, r, { order, start })
  const items = num.items.map((it) => ({ ...it, bubbles: down ? it.bubbles.map(swapXY) : it.bubbles }))
  const shaded = circles.filter((c) => c.filled).length / circles.length
  if (shaded > 0.12) flags.push('Many bubbles look shaded. Import a blank sheet, not one that was already answered.')
  if (!items.length) return { ok: false, reason: 'Bubbles were found but could not be grouped into items.', circles }
  const sizes = items.map((i) => i.bubbles.length)
  const common = median(sizes)
  const odd = items.filter((i) => i.bubbles.length !== common).map((i) => i.n)
  if (odd.length) flags.push(`Items ${listText(odd)} have a different number of bubbles than the rest (${common}). Check them in the preview.`)
  if (num.bands > 1) flags.push(`The sheet has ${num.bands} separate blocks. They were numbered one after the other, top to bottom.`)
  if (down) flags.push('The choices run downward on this sheet. They were read that way.')
  return { ok: true, mode: 'plain', ownSheet, boxes, circles, rPx: r, items, bands: num.bands, choicesDown: down, order, flags, page: nearPaper(gray.width, gray.height)?.value || null }
}

// Turn the items found (picture px) into the layout of the sheet in mm, given the transform H (px -> mm) and the pixel size.
export function layoutInMm(items, rPx, H, test) {
  const k = Math.hypot(H[0], H[3])
  const mm = items.map((it) => ({ n: it.n, bubbles: it.bubbles.map((b) => { const [x, y] = applyH(H, b.x, b.y); return { x, y, slot: b.slot } }) }))
  return { ...fitToTest(mm, test, rPx * k), all: mm.flatMap((i) => i.bubbles.map((b) => [round2(b.x), round2(b.y)])) }
}


// The test follows the sheet: the number of items (and, for a one-part multiple choice test, the number of choices) is set from
// what was found on the page, so the teacher never has to type it. Returns { parts, changed, count, choices }.
export function adaptParts(test, items) {
  const parts = test.parts || []
  const found = Math.min(items.length, MAX_ITEMS)
  if (!found) return { parts, changed: false, count: totalItems(test), choices: null }
  const common = Math.max(2, median(items.map((i) => i.bubbles.length)))
  let out = parts.map((p) => ({ ...p }))
  if (out.length === 1 && out[0].type === 'mc') {
    const choices = Math.min(4, common)
    out[0] = { ...out[0], count: found, choices: Math.min(Number(out[0].choices) || 4, choices) }
  } else {
    out = resizeParts(out, found) || [{ ...(out.find((p) => p.type === 'mc') || emptyPart('mc')), count: found }]
  }
  const same = out.length === parts.length && out.every((p, i) => p.count === parts[i].count && p.choices === parts[i].choices)
  return { parts: out, changed: !same, count: found, choices: out.length === 1 ? out[0].choices : null }
}

// The record kept on the test. `kind`: 'stamped' (boxes added, print it), 'boxes' (the page's own boxes were found and set) or
// 'lattice' (no boxes, read by the bubbles).
// image: a data URL of the page (the component makes the PNG).
export function customFrom({ kind, paper, name, fit, image = '', pages = 1, test = null, info = null }) {
  return { v: 1, kind, paper, name: String(name || '').slice(0, 80), bubbles: fit.bubbles, anchors: fit.all || [], image, pages, sig: test ? partsSig(test) : '', made: new Date().toISOString(), info }
}
// What a saved import looks like, for the "what was imported" view: items on the sheet, choices per item, numbering used.
export function sheetSummary(cs) {
  const per = new Map()
  for (const b of cs?.bubbles || []) per.set(b.n, (per.get(b.n) || 0) + 1)
  return { items: per.size, choices: per.size ? Math.max(...per.values()) : 0, order: cs?.info?.order || '', start: cs?.info?.start || 1 }
}
// What the imported layout was made for. If the parts change afterwards (items added, A-D turned into A-E ...) the layout is stale.
// The words for how a saved sheet is used.
export const kindLabel = (cs) => (cs?.kind === 'stamped' ? 'Black boxes added, for printing' : cs?.kind === 'boxes' ? 'Black boxes found and set' : 'Read without boxes')
export const partsSig = (t) => (t.parts || []).map((p) => `${p.type}${p.count}/${bubblesOf(p).length}`).join(',')
export const customStale = (t) => !!t?.customSheet && !!t.customSheet.sig && t.customSheet.sig !== partsSig(t)

// ---------------------------------------------------------------- 6. reading a page with no boxes

// Line up the circles found in a picture with the circles (`anchors`, mm) of the imported sheet. Starts from a rough fit and
// improves it three times. Returns { H (px -> mm), score (share of anchors matched), n }.
function lineUp(circles, anchors, H0) {
  let H = H0, score = 0, n = 0
  for (const reach of [4, 2.2, 1.2]) {
    const src = [], dst = []
    const mapped = circles.map((c) => applyH(H, c.x, c.y))
    const taken = new Set()
    let hit = 0
    for (const a of anchors) {
      let bi = -1, bd = reach
      for (let i = 0; i < mapped.length; i++) { const d = dist(mapped[i], a); if (d < bd && !taken.has(i)) { bd = d; bi = i } }
      if (bi >= 0) { taken.add(bi); src.push([circles[bi].x, circles[bi].y]); dst.push(a); hit++ }
    }
    score = hit / anchors.length; n = hit
    if (hit < 8) return { H, score, n }
    const next = homography(src, dst)
    if (!next || next.some((v) => !Number.isFinite(v))) return { H, score, n }
    H = next
  }
  return { H, score, n }
}

// Same result shape as scanSheet() so the Check page can use it as it is. Returns { ok: false, reason } when the page does not match.
export function scanByLattice(img, custom) {
  const P = paperOf(custom.paper), W = P.w, Hh = P.h
  const gray = img.gray ? img : toGray(img)
  const anchors = custom.anchors?.length ? custom.anchors : custom.bubbles.map((b) => [b.x, b.y])
  const { circles } = findCircles(gray)
  if (circles.length < 8) return { ok: false, reason: 'No bubbles were found in this picture. Fill the photo with the whole sheet and use good light.', flags: [] }
  const quads = [[[0, 0], [gray.width, 0], [gray.width, gray.height], [0, gray.height]]]
  const pq = paperQuad(gray)
  if (pq) quads.push(pq)
  const target = [[0, 0], [W, 0], [W, Hh], [0, Hh]]
  let best = null
  for (const quad of quads) for (let r = 0; r < 4; r++) {
    const q = [0, 1, 2, 3].map((i) => quad[(i + r) % 4])
    const H0 = homography(q, target)
    if (!H0) continue
    const fit = lineUp(circles, anchors, H0)
    if (!best || fit.score > best.score) best = fit
    if (best.score > 0.97) break
  }
  if (!best || best.score < 0.6) return { ok: false, reason: 'This page does not match the imported sheet. Make sure it is the same sheet and the whole page is in the picture.', flags: [] }
  const flags = ['Read without black boxes, by lining up the bubbles. Check the sheet in the preview.']
  const res = anchors.length ? best.n : 0
  const pxPerMm = Math.hypot(invert3(best.H)[0], invert3(best.H)[3])
  const dpi = Math.round(pxPerMm * 25.4)
  if (best.score < 0.85) flags.push(`Only ${Math.round(best.score * 100)}% of the bubbles were matched. The sheet may be bent or part of it is cut off.`)
  if (dpi < 150) flags.push(`The photo is small (about ${dpi} dpi). Bubbles may be hard to read. Take it closer or scan at 200 dpi or more.`)
  const rectified = warpGray(gray, best.H, W, Hh)
  return { ok: true, lattice: true, paper: P.value, paperLabel: P.label, found: 0, residual: 0, dpi, upsideDown: 'no', qr: false, flags, marks: [], rectified, quarterTurns: 0, qrText: '', qrInfo: null, qrFixed: 0, match: best.score, matched: res }
}


// How many of the sheet's bubbles (`anchors`, mm) have a circle of the picture on them, the sheet seen as it is and turned half a turn.
function turnScore(rect, anchors, W, Hh) {
  const { circles } = findCircles(rect)
  if (circles.length < 8) return null
  const pts = circles.map((c) => [c.x / rect.pxmm, c.y / rect.pxmm])
  const hit = (list) => { let n = 0; for (const a of anchors) if (list.some((p) => Math.abs(p[0] - a[0]) < 1.6 && Math.abs(p[1] - a[1]) < 1.6)) n++; return n / anchors.length }
  return { up: hit(pts), down: hit(pts.map(([x, y]) => [W - x, Hh - y])) }
}

const anchorsOf = (custom) => (custom?.anchors?.length ? custom.anchors : (custom?.bubbles || []).map((b) => [b.x, b.y]))

// Is a straightened picture of an imported sheet upside down? Judged by where the sheet's own bubbles are: 'yes', 'no' or 'unknown'.
// (Katuwang's own header ink and QR squares say nothing on a page with another layout, so they are not used for it.)
export function turnByBubbles(rect, custom, paperValue) {
  const anchors = anchorsOf(custom)
  if (!anchors.length || !rect) return 'unknown'
  const P = paperOf(paperValue || custom.paper)
  const sc = turnScore(rect, anchors, P.w, P.h)
  if (!sc) return 'unknown'
  if (sc.down > sc.up + 0.1) return 'yes'
  return sc.up >= 0.5 ? 'no' : 'unknown'
}

// Fix the turn of a scanSheet() result (made with noGuess) for an imported sheet. A QR that was read already settled it.
export function turnByBubblesResult(res, custom) {
  if (!res?.ok || res.qr || res.upsideDown !== 'unknown') return res
  const v = turnByBubbles(res.rectified, custom, res.paper)
  const P = paperOf(res.paper)
  const clean = (f) => !f.startsWith('Could not tell if the paper is upside down')
  if (v === 'yes') return { ...res, rectified: rotate180(res.rectified), H: turnH(res.H, P.w, P.h), upsideDown: 'yes', flags: [...res.flags.filter(clean), 'The paper was upside down in the photo. It was turned upright by its bubbles.'] }
  if (v === 'no') return { ...res, upsideDown: 'no', flags: res.flags.filter(clean) }
  return res
}

// A page whose own boxes were set (kind 'boxes'): the boxes straighten it exactly as they do any Katuwang sheet. The six boxes look
// the same upside down, so when there is no QR code to say which way is up, the bubbles of the sheet decide.
// Same result shape as scanSheet() (a sheet turned by its bubbles also says so in `flags`).
export function scanByBoxes(img, custom) {
  const gray = img.gray ? img : toGray(img)
  let res = scanSheet(gray, { papers: [custom.paper], noGuess: true })
  if (!res.ok) { const any = scanSheet(gray, { noGuess: true }); if (any.ok) res = any }
  return turnByBubblesResult(res, custom)
}

// ---------------------------------------------------------------- 7. photos from a phone

// Quarter turns of a grey picture (clockwise).
export function rotateGray(g, turns = 0) {
  let cur = g
  for (let t = 0; t < ((turns % 4) + 4) % 4; t++) {
    const { data, width: w, height: h } = cur, out = new Uint8ClampedArray(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = data[y * w + x]
    cur = { data: out, width: h, height: w, gray: true }
  }
  return cur
}

// A photo of a sheet lying on a table: find the paper, flatten it to a paper size at `pxmm` pixels per mm.
// Returns { ok, gray, paper } or { ok: false } when the paper edges are not clear (then the picture is used as it is).
export function flattenPhoto(gray, { pxmm = 8, papers } = {}) {
  const q = paperQuad(gray)
  if (!q) return { ok: false }
  const wpx = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, hpx = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2
  const quad = wpx > hpx ? [q[3], q[0], q[1], q[2]] : q // the sheet is taller than wide: turn the corners a quarter if not
  const asp = Math.min(wpx, hpx) / Math.max(wpx, hpx)
  const list = papers?.length ? PAPERS.filter((p) => papers.includes(p.value)) : PAPERS
  const P = [...list].sort((a, b) => Math.abs(asp - a.w / a.h) - Math.abs(asp - b.w / b.h))[0]
  if (Math.abs(asp - P.w / P.h) / (P.w / P.h) > 0.12) return { ok: false }
  const H = homography(quad, [[0, 0], [P.w, 0], [P.w, P.h], [0, P.h]])
  if (!H) return { ok: false }
  const w = warpGray(gray, H, P.w, P.h, pxmm)
  return { ok: true, gray: { data: w.data, width: w.width, height: w.height, gray: true }, paper: P.value }
}

export { PX_MM, totalItems }
