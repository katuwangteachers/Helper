// builder S5b: read the TOS table of a PDF that has real text (not a scan) into a grid of text cells, like readTosFile does for Excel and Word.
// gridFromItems is pure (tested in Node); readPdfGrid needs the `pdfjs-dist` package, loaded only when a PDF is chosen.

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// items: [{ str, x, y, w }] of one page (y grows downwards). -> [[cell, cell, ...], ...] one array per printed line.
// Words on one line (same y, within `tol`) are cut into cells where the gap is wider than a space or two.
export function gridFromItems(items, { tol = 3, gap = 7 } = {}) {
  const live = items.filter((i) => squash(i.str))
  const sorted = [...live].sort((a, b) => a.y - b.y || a.x - b.x)
  const lines = []
  for (const it of sorted) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last.y - it.y) <= tol) last.items.push(it)
    else lines.push({ y: it.y, items: [it] })
  }
  const out = []
  for (const ln of lines) {
    const row = []
    for (const it of ln.items.sort((a, b) => a.x - b.x)) {
      const prev = row[row.length - 1]
      if (prev && it.x - prev.end <= gap) { prev.text += (it.x - prev.end > 1 ? ' ' : '') + it.str; prev.end = it.x + it.w }
      else row.push({ x: it.x, end: it.x + it.w, text: it.str })
    }
    out.push(row)
  }
  // A long competency wraps onto the next printed line: one cell that starts where the line above starts belongs to that cell.
  const merged = []
  for (const row of out) {
    const prev = merged[merged.length - 1]
    if (prev && prev.length > 1 && row.length === 1 && Math.abs(row[0].x - prev[0].x) <= 4) prev[0] = { ...prev[0], text: `${prev[0].text} ${row[0].text}`, end: Math.max(prev[0].end, row[0].end) }
    else merged.push(row)
  }
  return merged.map((r) => r.map((c) => squash(c.text))).filter((r) => r.some(Boolean))
}

// Returns a grid of all pages. Throws Error with a plain message.
export async function readPdfGrid(bytes) {
  let doc
  try {
    const pdfjs = await import('pdfjs-dist')
    if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
    doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise
  } catch {
    throw new Error('Could not read that PDF. Is it damaged or password-protected? You can copy the table and paste it instead.')
  }
  const grid = []
  for (let p = 1; p <= Math.min(doc.numPages, 30); p++) {
    const page = await doc.getPage(p)
    const tc = await page.getTextContent()
    const items = tc.items.filter((i) => typeof i.str === 'string').map((i) => ({ str: i.str, x: i.transform[4], y: -i.transform[5], w: i.width || 0 }))
    grid.push(...gridFromItems(items))
  }
  if (!grid.length) throw new Error('That PDF has no text in it (it may be a scan or a picture). Copy the table and paste it instead.')
  return grid
}
