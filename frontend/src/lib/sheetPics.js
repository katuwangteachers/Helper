// sheets S1: the picture of every checked answer sheet is kept (the `scans` store, one row per learner and page), so the
// teacher can come back and review it. The straightened sheet is saved small (grey JPEG, 4 px per mm); the bubble positions of
// its page and the reading shift are saved beside it, and the rings (green right, red wrong, orange two bubbles, purple fixed)
// are drawn again from the SAVED ANSWERS of the score record - so a fix or a re-score shows on the picture too.
// Pure helpers first (tested in node), then the few that need a canvas (browser only).
import { keyForSet } from './tests.js'
import { PX_MM } from './scan.js'

export const SAVE_PX = 4 // pixels per mm of the saved picture (the checker works at 6)
export const MAX_PIC_CHARS = 420000 // the server keeps up to 500,000 characters per scan row; the rest is the bubble list
export const QUALITIES = [0.62, 0.5, 0.4, 0.3]
const r2 = (x) => Math.round(x * 100) / 100

export const picId = (testId, learnerId, page) => `pic_${testId}_${learnerId}_${page}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100)
export const isPic = (s) => /^pic_/.test(s?.id || '')

// Score records that came from a read sheet (a typed score or an absent mark has no sheet).
export const sheetRecords = (records) => (records || []).filter((r) => r && !r.manual && r.answers && Object.keys(r.answers).length > 0)

// The first url (best quality first) that fits; the smallest one when none does.
export function fitUrl(toUrl, qualities = QUALITIES, max = MAX_PIC_CHARS) {
  let url = ''
  for (const q of qualities) { url = toUrl(q); if (url.length <= max) return url }
  return url
}

// The saved row. `bubbles` = [{ n, tag, x, y, r }] (mm) of the page that was read, `shift` = [dx, dy] the reading found.
export function picRecord({ test, learner, set = '', page = 1, paper = '', bubbles, shift = [0, 0], file = '', img, w, h, now = new Date().toISOString() }) {
  return {
    id: picId(test.id, learner.id, page), testId: test.id, learnerId: learner.id, page, set, paper, file, at: now,
    shift: [r2(shift[0] || 0), r2(shift[1] || 0)], w, h, px: SAVE_PX,
    b: bubbles.map((b) => [b.n, b.tag, r2(b.x), r2(b.y), r2(b.r)]), img,
  }
}
export const bubblesOf = (pic) => (pic?.b || []).map(([n, tag, x, y, r]) => ({ n, tag, x, y, r }))

// How one item looks: 'good' | 'bad' | 'warn' (two bubbles) | 'blank' | 'void' | 'nokey' (no key to compare with).
export function itemState(a, key, special, n) {
  const sp = special[n] || '', want = key[n - 1] || ''
  if (sp === 'void') return 'void'
  if (sp === 'bonus') return 'good'
  if (a?.st === 'double') return 'warn'
  if (!a || !a.a) return 'blank'
  if (!key.some((k) => k) || !want) return 'nokey'
  return (a.st === 'ok' || a.st === 'light') && a.a === want ? 'good' : 'bad'
}
// Every item of a saved record with its state: [{ n, a, state, fixed, key, special }], in item order.
export function itemRows(test, rec) {
  const { key, special } = keyForSet(test, rec.set || 'A')
  return Object.keys(rec.answers || {}).map(Number).sort((a, b) => a - b).map((n) => {
    const a = rec.answers[n]
    return { n, a: a.a || '', state: itemState(a, key, special, n), fixed: !!a.fx, key: key[n - 1] || '', special: special[n] || '' }
  })
}
export function tally(rows) {
  const c = { right: 0, wrong: 0, none: 0 }
  for (const r of rows) { if (r.state === 'good') c.right++; else if (r.state === 'bad') c.wrong++; else if (r.state === 'blank' || r.state === 'warn') c.none++ }
  return c
}

// The rings to draw on one picture: [{ x, y, r, kind }] in mm (the reading shift is added here). kind: right | wrong | double | nokey | fixed | answer.
export function ringsOf(pic, rec, test) {
  const { key, special } = keyForSet(test, rec.set || pic.set || 'A')
  const bubbles = bubblesOf(pic), [sx, sy] = pic.shift || [0, 0]
  const find = (n, tag) => bubbles.find((b) => b.n === n && b.tag === tag)
  const out = [], seen = new Set()
  for (const b of bubbles) {
    if (seen.has(b.n)) continue
    seen.add(b.n)
    const a = rec.answers?.[b.n]
    if (!a) continue
    const st = itemState(a, key, special, b.n)
    if (st === 'void' || st === 'blank') continue
    const tags = a.st === 'double' ? String(a.a).split('') : [a.a]
    for (const tag of tags) {
      const m = find(b.n, tag); if (!m) continue
      const kind = st === 'warn' ? 'double' : st === 'nokey' ? 'nokey' : st === 'good' ? 'right' : 'wrong'
      out.push({ x: m.x + sx, y: m.y + sy, r: m.r, kind })
      if (a.fx) out.push({ x: m.x + sx, y: m.y + sy, r: m.r * 0.96, kind: 'fixed' })
    }
    if (st === 'bad' && key[b.n - 1]) { const k = find(b.n, key[b.n - 1]); if (k) out.push({ x: k.x + sx, y: k.y + sy, r: k.r, kind: 'answer' }) }
  }
  return out
}

// The score written on the picture (like a teacher's red pen): { text, x, y, h } in mm, right-aligned at x, centred at y.
// It goes under the last row of bubbles when there is room, else in the top right corner. The page's own score is used when the
// record keeps one per page; a sheet with no key shows "–".
export function scoreMark(pic, rec) {
  const pg = rec?.pages?.[pic.page] || {}
  const score = pg.score !== undefined ? pg.score : rec?.score, total = pg.total ?? rec?.total
  const px = pic.px || SAVE_PX, wmm = (pic.w || 0) / px, hmm = (pic.h || 0) / px
  const bottom = Math.max(0, ...bubblesOf(pic).map((b) => b.y + b.r)), H = 11
  const room = hmm - bottom
  const y = room >= H + 12 ? bottom + Math.min(room / 2, 16) : 7
  return { text: `${score ?? '–'} / ${total ?? ''}`.trim(), x: wmm - 10, y, h: H }
}

export const RING_STYLE = {
  right: ['rgba(30, 150, 80, 0.98)', 3], wrong: ['rgba(210, 55, 40, 0.98)', 3], double: ['rgba(230, 150, 20, 0.98)', 3],
  nokey: ['rgba(40, 110, 200, 0.95)', 3], fixed: ['rgba(110, 70, 190, 0.98)', 2], answer: ['rgba(30, 150, 80, 0.95)', 2],
}

// ---------------------------------------------------------------- browser only (canvas)
// The straightened sheet (grey pixels, 6 px per mm) as a small JPEG data URL that fits the server's limit: { img, w, h }.
export function sheetJpeg(rect) {
  const full = document.createElement('canvas'); full.width = rect.width; full.height = rect.height
  const fx = full.getContext('2d'), id = fx.createImageData(rect.width, rect.height)
  for (let i = 0; i < rect.data.length; i++) { const v = rect.data[i]; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255 }
  fx.putImageData(id, 0, 0)
  const k = SAVE_PX / PX_MM, w = Math.round(rect.width * k), h = Math.round(rect.height * k)
  const out = document.createElement('canvas'); out.width = w; out.height = h
  const ox = out.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, w, h); ox.drawImage(full, 0, 0, w, h)
  return { img: fitUrl((q) => out.toDataURL('image/jpeg', q)), w, h }
}

export function drawRings(ctx, rings, px = SAVE_PX) {
  for (const g of rings) {
    const [color, width] = RING_STYLE[g.kind]
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(g.kind === 'answer' ? [6, 5] : [])
    ctx.beginPath(); ctx.arc(g.x * px, g.y * px, g.r * 1.35 * px, 0, 6.2832); ctx.stroke()
  }
  ctx.setLineDash([])
}

export function drawScore(ctx, pic, rec) {
  const m = scoreMark(pic, rec), px = pic.px || SAVE_PX
  ctx.save()
  ctx.font = `bold ${m.h * 0.62 * px}px sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'
  const bw = ctx.measureText(m.text).width + 8 * px, bh = m.h * px, bx = m.x * px - bw, by = m.y * px - bh / 2
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'; ctx.strokeStyle = 'rgba(210, 55, 40, 0.98)'; ctx.lineWidth = 0.9 * px
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 2 * px) : ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke()
  ctx.fillStyle = 'rgba(190, 40, 30, 1)'; ctx.fillText(m.text, bx + bw / 2, by + bh / 2 + px * 0.3)
  ctx.restore()
}

export const loadImage = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('IMG')); i.src = url })

// The saved picture with its rings burnt in, as JPEG bytes (for the Excel file): { bytes, w, h }.
export async function renderPicBytes(pic, rec, test) {
  const img = await loadImage(pic.img)
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height
  const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0)
  drawRings(ctx, ringsOf(pic, rec, test), pic.px || SAVE_PX)
  drawScore(ctx, pic, rec)
  const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.7))
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height }
}

// checkprint S1: the saved picture as a JPEG data URL for the print preview, with or without the rings and the score box: { url, w, h }.
export async function renderPicUrl(pic, rec, test, { rings = true, score = true, quality = 0.85 } = {}) {
  const img = await loadImage(pic.img)
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height
  const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0)
  const px = pic.px || SAVE_PX
  if (rings) drawRings(ctx, ringsOf(pic, rec, test), px)
  if (score) drawScore(ctx, pic, rec)
  return { url: cv.toDataURL('image/jpeg', quality), w: cv.width, h: cv.height }
}
