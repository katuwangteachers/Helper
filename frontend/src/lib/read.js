// Bubble reading and scoring (s16). Pure functions on the straightened sheet from scan.js (6 px per mm, grey).
// readBubbles() looks at every bubble of the sheet layout (sheet.js `bubbles`, in mm) and measures how much of it is shaded.
// readItems() turns the measures into one answer per item: ok / light / double / blank.
// scoreItems() compares the answers with the key of the sheet's set (tests.js keyForSet), honouring bonus and void items.
import { PX_MM } from './scan.js'
import { itemList, keyForSet } from './tests.js'

export const MARK_AT = 0.45 // share of the bubble that is dark for a clear mark
export const LIGHT_AT = 0.2 // below this the bubble counts as empty
const EMPTY_MIN = 0.08 // an empty-bubble level below this is noise: nothing is taken off
const EMPTY_MAX = 0.4 // and never more than this, so a sheet that is mostly shaded is not wiped out
const REL = 0.6 // a second bubble counts as marked when it is at least this much of the darkest one

const pct = (arr, p) => { if (!arr.length) return 0; const s = Array.from(arr).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }

// Grey value at a point (nearest pixel, outside the picture = paper white).
const at = (g, x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi < 0 || yi < 0 || xi >= g.width || yi >= g.height ? 255 : g.data[yi * g.width + xi] }

// How well a circle of radius r (mm) sits at (x, y) mm: the grey just outside the ring minus the grey on the ring (bigger = better).
function ringScore(g, x, y, r) {
  let ring = 0, out = 0, n = 0
  for (let a = 0; a < 24; a++) {
    const c = Math.cos(a * 0.2618), s = Math.sin(a * 0.2618)
    ring += at(g, (x + c * (r - 0.05)) * PX_MM, (y + s * (r - 0.05)) * PX_MM)
    out += at(g, (x + c * (r + 0.6)) * PX_MM, (y + s * (r + 0.6)) * PX_MM)
    n++
  }
  return (out - ring) / n
}

// Best small shift (mm) of the bubble centre within +-reach around (cx, cy).
function bestShift(g, x, y, r, reach, step, cx = 0, cy = 0) {
  let best = { dx: cx, dy: cy, s: -1e9 }
  for (let dy = cy - reach; dy <= cy + reach + 1e-9; dy += step) for (let dx = cx - reach; dx <= cx + reach + 1e-9; dx += step) {
    const s = ringScore(g, x + dx, y + dy, r)
    if (s > best.s) best = { dx, dy, s }
  }
  return best
}


// share of the inner disc covered by dark ink that is at least ~0.7 mm wide (opening of the dark mask). A pen slash is thin.
function thickShare(g, x, y, rin, paper) {
  const R = Math.ceil(rin) + 3, S = 2 * R + 1, m = new Uint8Array(S * S)
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) m[j * S + i] = at(g, Math.round(x) - R + i, Math.round(y) - R + j) < paper * 0.8 ? 1 : 0
  const K = THICK_R
  const er = new Uint8Array(S * S), op = new Uint8Array(S * S)
  for (let j = K; j < S - K; j++) for (let i = K; i < S - K; i++) { let ok = 1; for (let dj = -K; dj <= K && ok; dj++) for (let di = -K; di <= K; di++) if (!m[(j + dj) * S + i + di]) { ok = 0; break } er[j * S + i] = ok }
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (er[j * S + i]) for (let dj = -K; dj <= K; dj++) for (let di = -K; di <= K; di++) op[(j + dj) * S + i + di] = 1
  let n = 0, t = 0
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (Math.hypot(i - R, j - R) <= rin) { t++; n += op[j * S + i] }
  return t ? n / t : 0
}
export const THICK_R = 2 // half width (px) of the opening: ink thinner than about 0.8 mm is a line, not shading
export const THICK_MIN = 0.3 // share of the bubble that must be covered by thick ink for the bubble to count as shaded solid

// The printed rows can be a little closer or farther apart than the layout built now (a page printed "fit to page", another printer, a
// bent sheet), so rings that fit at the top of a block are a whole row off at the bottom. Each block (bubbles that sit close together,
// one column of items) is therefore fitted on its own: a shift up/down and a row spacing scale about its top row, looked at on the rings.
function blocksOf(bubbles) {
  const pts = bubbles.length > 300 ? bubbles.filter((_, i) => i % Math.ceil(bubbles.length / 300) === 0) : bubbles
  const nn = pts.map((a) => { let d = Infinity; for (const b of bubbles) if (b !== a) { const e = Math.hypot(a.x - b.x, a.y - b.y); if (e > 0.5 && e < d) d = e } return d }).filter(Number.isFinite)
  if (!nn.length) return [bubbles]
  const link = [...nn].sort((p, q) => p - q)[nn.length >> 1] * 1.3
  const parent = bubbles.map((_, i) => i)
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
  const order = bubbles.map((_, i) => i).sort((p, q) => bubbles[p].x - bubbles[q].x)
  for (let a = 0; a < order.length; a++) for (let c = a + 1; c < order.length; c++) {
    const A = bubbles[order[a]], B = bubbles[order[c]]
    if (B.x - A.x > link) break
    if (Math.hypot(A.x - B.x, A.y - B.y) <= link) parent[find(order[c])] = find(order[a])
  }
  const groups = new Map()
  bubbles.forEach((b, i) => { const k = find(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b) })
  return [...groups.values()]
}
function fitBlock(rect, block) {
  if (block.length < 8) return block
  const top = Math.min(...block.map((b) => b.y))
  const at = (s, dy, b) => ({ ...b, y: top + (b.y - top) * s + dy })
  const step = block.length > 48 ? Math.ceil(block.length / 48) : 1
  const sample = block.filter((_, i) => i % step === 0)
  const score = (s, dy) => { let t = 0; for (const b of sample) { const m = at(s, dy, b); t += ringScore(rect, m.x, m.y, m.r) } return t / sample.length - 3 * Math.abs(s - 1) - 0.03 * Math.abs(dy) }
  const all = []
  for (let s = 0.84; s <= 1.16 + 1e-9; s += 0.015) for (let dy = -18; dy <= 18 + 1e-9; dy += 0.5) all.push({ sc: score(s, dy), s, dy })
  const picks = []
  for (const c of all.sort((p, q) => q.sc - p.sc)) { if (picks.length >= 6) break; if (picks.every((q) => Math.abs(q.s - c.s) > 0.03 || Math.abs(q.dy - c.dy) > 1.5)) picks.push(c) }
  let best = null
  for (const c of picks) for (let s = c.s - 0.015; s <= c.s + 0.015 + 1e-9; s += 0.0025) for (let dy = c.dy - 0.5; dy <= c.dy + 0.5 + 1e-9; dy += 0.1) { const sc = score(s, dy); if (!best || sc > best.sc) best = { sc, s, dy } }
  return block.map((b) => at(best.s, best.dy, b))
}
export function fitBlocks(rect, bubbles) {
  const blocks = blocksOf(bubbles)
  const moved = new Map()
  for (const bl of blocks) { const out = fitBlock(rect, bl); bl.forEach((b, i) => moved.set(b, out[i])) }
  return bubbles.map((b) => moved.get(b) || b)
}

// Which printed layout is this sheet? `options` = [{ key, bubbles }]: the bubble list of the sheet for each bubble size (or other print choice) that
// could have been used. Each is moved around the photo (+-reach mm) and scored by how well its rings sit on printed circles; the best one wins and
// comes back already moved. A sheet printed with another bubble size, or another header height, then still lines up. Returns { key, bubbles, score, dx, dy }.
export function fitBubbles(rect, options, reach = 5) {
  let best = null
  for (const o of options) {
    if (!o.bubbles.length) continue
    const step = Math.max(1, Math.floor(o.bubbles.length / 60)) | 1 // odd, so the sample takes every letter, not only A
    const sample = o.bubbles.filter((_, i) => i % step === 0)
    // The printed header can sit a few mm (even a row or two) higher or lower than the layout built now, for example when the school's
    // letterhead lines changed after printing. The search is tall for that. Rows repeat, so a move of exactly one row fits almost as well
    // as the true place; the ends of the grid tell them apart (the moved grid hangs off the last row), and the tiny cost of a move breaks
    // an exact tie toward the smaller move.
    const reachY = Math.max(reach, 16)
    const score = (dx, dy) => { let t = 0; for (const b of sample) t += ringScore(rect, b.x + dx, b.y + dy, b.r); return t / sample.length - 0.05 * Math.hypot(dx, dy) }
    let top = null
    const all = []
    const scan = (x0, x1, y0, y1, st, keep) => { for (let dy = y0; dy <= y1 + 1e-9; dy += st) for (let dx = x0; dx <= x1 + 1e-9; dx += st) { const sc = score(dx, dy); if (keep) all.push({ sc, dx, dy }); if (!top || sc > top.sc) top = { sc, dx, dy } } }
    scan(-reach, reach, -reachY, reachY, 0.5, true) // a ring is about 0.3 mm thick: a step of half a mm still touches it
    // The best few places (a whole row apart from each other) are each looked at closer: the true place is rarely on the half mm grid,
    // and the place one row away is, so it must not win just for that.
    const picks = []
    for (const c of all.sort((p, q) => q.sc - p.sc)) { if (picks.length >= 8) break; if (picks.every((q) => Math.hypot(q.dx - c.dx, q.dy - c.dy) > 1.5)) picks.push(c) }
    top = null
    for (const c of picks) scan(c.dx - 0.5, c.dx + 0.5, c.dy - 0.5, c.dy + 0.5, 0.1, false)
    if (!best || top.sc > best.score) best = { key: o.key, score: top.sc, dx: Math.round(top.dx * 100) / 100, dy: Math.round(top.dy * 100) / 100, bubbles: o.bubbles }
  }
  if (!best) return null
  // the block fit starts from the layout as built (only moved across): it looks for its own up/down place, so a drifted sheet is not
  // held back by the whole-sheet shift
  const placed = best.bubbles.map((b) => ({ ...b, x: b.x + best.dx }))
  return { ...best, bubbles: fitBlocks(rect, placed) }
}

const median = (a) => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1] }

// Measure every bubble. `bubbles` = [{ n, tag, x, y, r }] in mm. Returns { reads: [{ n, tag, fill, dark, ring }], match, shift }.
//   fill  = share of the inner disc that is clearly darker than the paper around it (0 to 1)
//   dark  = how dark that disc is on average (0 to 1)
//   ring  = the ring was found (a printed bubble sits here)
export function readBubbles(rect, bubbles) {
  if (!bubbles.length) return { reads: [], match: 1, shift: [0, 0] }
  const r0 = bubbles[0].r
  // 1) one shift for the whole sheet: the middle of the best shifts of bubbles with a clear ring
  const first = bubbles.map((b) => bestShift(rect, b.x, b.y, b.r, 1.0, 0.25))
  const strong = first.filter((f) => f.s > 25)
  const gx = median(strong.map((f) => f.dx)), gy = median(strong.map((f) => f.dy))
  const reads = []
  let ringsOk = 0
  for (const b of bubbles) {
    // 2) a small extra shift for this bubble
    const sh = bestShift(rect, b.x + gx, b.y + gy, b.r, 0.3, 0.15)
    const ring = sh.s > 25
    const x = (b.x + gx + sh.dx) * PX_MM, y = (b.y + gy + sh.dy) * PX_MM
    const rin = b.r * 0.62 * PX_MM, ra = b.r * 1.35 * PX_MM, rb = b.r * 1.8 * PX_MM
    const inner = [], around = []
    for (let yy = Math.floor(y - rb); yy <= Math.ceil(y + rb); yy++) for (let xx = Math.floor(x - rb); xx <= Math.ceil(x + rb); xx++) {
      const d = Math.hypot(xx - x, yy - y)
      if (d <= rin) inner.push(at(rect, xx, yy))
      else if (d >= ra && d <= rb) around.push(at(rect, xx, yy))
    }
    const paper = Math.max(60, pct(around, 0.8)) // paper level next to this bubble (the brighter pixels of the ring around it)
    let sum = 0, dark = 0
    for (const v of inner) { sum += v; if (v < paper * 0.8) dark++ }
    const mean = inner.length ? sum / inner.length : paper
    const fill = inner.length ? dark / inner.length : 0
    const thick = thickShare(rect, x, y, rin, paper)
    if (ring || fill >= MARK_AT) ringsOk++
    reads.push({ n: b.n, tag: b.tag, thick, fill: Math.round(fill * 100) / 100, dark: Math.max(0, Math.round((1 - mean / paper) * 100) / 100), ring })
  }
  // 3) a sheet with the letter printed INSIDE each bubble (an imported one) shows that ink in an empty bubble too, and a dim photo adds
  // shadow. What an empty bubble of each letter reads is taken off, so only the shading on top counts. Most bubbles of a letter are
  // empty, so the 25th percentile of its fills is the empty level. A sheet with empty bubbles (no letter) has a level near 0: unchanged.
  const byTag = new Map()
  for (const r of reads) { if (!byTag.has(r.tag)) byTag.set(r.tag, []); byTag.get(r.tag).push(r.fill) }
  const base = new Map()
  for (const [tag, v] of byTag) { const lvl = v.length >= 8 ? pct(v, 0.25) : 0; base.set(tag, lvl >= EMPTY_MIN ? Math.min(lvl, EMPTY_MAX) : 0) }
  // A light pencil shades less of the bubble than a dark one, and the letter already covers part of it, so what is left over the empty
  // level is stretched to the sheet's own shaded level (its 95th percentile): a faint but real mark then still counts as a mark.
  const all = reads.map((r) => r.fill)
  const top = pct(all, 0.95)
  for (const r of reads) {
    const e = base.get(r.tag)
    if (!e) continue
    const span = Math.max(0.2, Math.min(1, top) - e) // never stretch from less than 0.2 of room: that would turn noise into marks
    r.raw = r.fill
    r.fill = Math.round(Math.min(1, Math.max(0, (r.fill - e) / span)) * 100) / 100
  }
  return { reads, match: ringsOk / bubbles.length, shift: [Math.round(gx * 100) / 100, Math.round(gy * 100) / 100] }
}

// One answer per item from the bubble measures.
// status: 'ok' (one clear mark), 'light' (one faint mark), 'double' (two or more marks), 'blank' (nothing shaded).
export function readItems(reads) {
  const byItem = new Map()
  for (const r of reads) { if (!byItem.has(r.n)) byItem.set(r.n, []); byItem.get(r.n).push(r) }
  const out = []
  for (const [n, list0] of byItem) {
    let list = list0
    const fills = Object.fromEntries(list.map((r) => [r.tag, r.fill]))
    // A thin line of ink (a checker's pen slash, a stray stroke) is not a shaded bubble. When one bubble of the item is shaded solid,
    // the bubbles with only thin ink are not counted. When none is solid (a light, grainy pencil) everything counts as before.
    const solid = list.some((r) => (r.thick ?? 1) >= THICK_MIN)
    if (solid) list = list.map((r) => ((r.thick ?? 1) >= THICK_MIN ? r : { ...r, fill: 0 }))
    const top = Math.max(...list.map((r) => r.fill))
    if (top < LIGHT_AT) { out.push({ n, status: 'blank', answer: '', marks: [], fills }); continue }
    const marks = list.filter((r) => r.fill >= Math.max(LIGHT_AT, REL * top)).map((r) => r.tag)
    if (marks.length > 1) out.push({ n, status: 'double', answer: '', marks, fills })
    else out.push({ n, status: top >= MARK_AT ? 'ok' : 'light', answer: marks[0], marks, fills })
  }
  return out.sort((a, b) => a.n - b.n)
}

// Compare the answers of ONE sheet page with the key of its set.
// `bubbles` is the bubble list of this page (so a page 2 only scores its own items). Returns null parts when there is no key yet.
export function scoreItems(test, set, items, onPage = null) {
  const { key, special } = keyForSet(test, set || 'A')
  const list = itemList(test)
  const haveKey = key.some((k) => k)
  const rows = []
  let score = 0, total = 0, right = 0, wrong = 0, blank = 0, doubles = 0, light = 0
  for (const it of items) {
    if (onPage && !onPage.has(it.n)) continue
    const info = list[it.n - 1]
    const pts = Number(info?.part.points) || 0
    const sp = special[it.n] || ''
    const want = key[it.n - 1] || ''
    let correct = null, got = 0
    if (sp === 'void') correct = null
    else if (sp === 'bonus') { correct = true; got = pts }
    else if (want) { correct = it.status === 'ok' || it.status === 'light' ? it.answer === want : false; if (correct) got = pts }
    if (sp !== 'void') total += pts
    if (sp !== 'void' && (sp === 'bonus' || want)) { score += got }
    if (sp !== 'void') {
      if (it.status === 'blank') blank++
      else if (it.status === 'double') doubles++
      else if (it.status === 'light') light++
      if (correct === true && sp !== 'bonus') right++
      else if (correct === false) wrong++
    }
    rows.push({ ...it, key: want, special: sp, correct, points: got, max: sp === 'void' ? 0 : pts })
  }
  return { rows, haveKey, score: Math.round(score * 100) / 100, total: Math.round(total * 100) / 100, right, wrong, blank, doubles, light }
}

// Plain-words flags for one read sheet (like the old checker: many blanks, many doubles, low match).
export function readFlags({ match, items }) {
  const out = []
  const n = items.length
  const blanks = items.filter((i) => i.status === 'blank').length, doubles = items.filter((i) => i.status === 'double').length, light = items.filter((i) => i.status === 'light').length
  if (match < 0.6) out.push('The bubbles do not line up with this test. It may be another test, another page or another paper size.')
  else if (n >= 5 && blanks / n > 0.3) out.push(`${blanks} of ${n} items are blank. Is the whole sheet in the photo, or did the learner skip many items?`)
  if (doubles >= 3) out.push(`${doubles} items have two or more bubbles shaded.`)
  if (light >= 3) out.push(`${light} marks are faint. Check them, or ask the learner to shade darker next time.`)
  return out
}

// s19: the teacher's corrections. `fixes` = { [item number]: 'B' } (the bubble that counts) or { [n]: '' } (no answer).
// A fixed item becomes a clear answer (status 'ok', `fixed: true`) so it is scored and no longer "needs a look".
export function applyFixes(items, fixes = {}) {
  return items.map((it) => {
    if (!Object.prototype.hasOwnProperty.call(fixes, it.n)) return it
    const a = fixes[it.n] || ''
    return a ? { ...it, status: 'ok', answer: a, marks: [a], fixed: true } : { ...it, status: 'blank', answer: '', marks: [], fixed: true }
  })
}

// All in one step for a straightened sheet. `fixes` (s19) are the teacher's corrections for this sheet.
export function checkSheet(rect, pageBubbles, test, set, fixes = {}) {
  const { reads, match, shift } = readBubbles(rect, pageBubbles)
  const items = applyFixes(readItems(reads), fixes)
  const result = scoreItems(test, set, items, new Set(pageBubbles.map((b) => b.n)))
  return { ...result, match, shift, flags: readFlags({ match, items }) }
}
