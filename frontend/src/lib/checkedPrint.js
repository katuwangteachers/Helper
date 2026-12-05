// checkprint S1: printing the checked answer sheets, 1, 2 or 4 on a page like the answer sheet generator.
// Pure: the page geometry comes from pageGeometry() in sheet.js, so the cells and the cut lines are the same ones the Print page draws.

// The pictures to print, in class order then page order. `list` = checked sheet records already in class order,
// `pics` = the saved pictures of the test, `ids` = a Set of learner ids, or null for everybody.
export function printItems({ list, pics, ids = null }) {
  const out = []
  for (const rec of list || []) {
    if (ids && !ids.has(rec.learnerId)) continue
    const mine = (pics || []).filter((p) => p.learnerId === rec.learnerId).sort((a, b) => a.page - b.page)
    for (const pic of mine) out.push({ rec, pic })
  }
  return out
}

// Where a picture goes inside its cell: as large as fits, never stretched, centred. mm on the physical page.
export function fitBox(cell, sheetW, sheetH, imgW, imgH) {
  const r = (n) => Math.round(n * 100) / 100
  const bw = sheetW * cell.s, bh = sheetH * cell.s
  const k = Math.min(bw / (imgW || 1), bh / (imgH || 1))
  const w = imgW * k, h = imgH * k
  return { x: r(cell.x + (bw - w) / 2), y: r(cell.y + (bh - h) / 2), w: r(w), h: r(h) }
}

// Keeps the saved choice only if it is one we know; the paper starts from the Print page paper.
export function cleanCheckedPrint(saved, fallbackPaper = 'a4') {
  const s = saved || {}
  return {
    paper: ['a4', 'letter', 'long'].includes(s.paper) ? s.paper : ['a4', 'letter', 'long'].includes(fallbackPaper) ? fallbackPaper : 'a4',
    arrange: ['single', 'side', 'grid'].includes(s.arrange) ? s.arrange : 'single',
    rings: s.rings !== false,
    score: s.score !== false,
  }
}
