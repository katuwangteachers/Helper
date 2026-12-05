// Browser side of importing a sheet (s40): turn a chosen file (picture, PDF or Word) into grey pixels of ONE page.
import { toGray, pdfImages } from './scan.js'
import { imageDataOf } from './scanLoad.js'
import { openZip } from './zip.js'

const kindOf = (f) => (f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? 'pdf' : /\.docx$/i.test(f.name) || f.type.includes('wordprocessingml') ? 'docx' : 'image')
const grayOf = async (blob, maxSide = 3200) => ({ ...toGray(await imageDataOf(blob, maxSide)), gray: true })

// A PDF page drawn to a canvas at about 200 dpi. Needs the `pdfjs-dist` package: run `npm install pdfjs-dist@4` in the frontend folder. It is loaded only when a PDF is chosen.
async function renderPdf(file, pageNo) {
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default // Vite gives the worker file's address
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await doc.getPage(Math.min(pageNo, doc.numPages))
  const base = page.getViewport({ scale: 1 })
  const vp = page.getViewport({ scale: Math.min(200 / 72, 3200 / Math.max(base.width, base.height)) })
  const cv = Object.assign(document.createElement('canvas'), { width: Math.round(vp.width), height: Math.round(vp.height) })
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height)
  await page.render({ canvasContext: ctx, viewport: vp }).promise
  const out = { ...toGray(ctx.getImageData(0, 0, cv.width, cv.height)), gray: true }
  return { gray: out, pages: doc.numPages }
}

// Returns { gray, pages, name }. Throws Error('NO_RENDER' | 'DOCX_NO_PICTURE' | 'BAD_FILE').
export async function loadSheetFile(file, pageNo = 1) {
  const kind = kindOf(file)
  if (kind === 'image') return { gray: await grayOf(file), pages: 1, name: file.name }
  if (kind === 'pdf') {
    try { return { ...(await renderPdf(file, pageNo)), name: file.name } } catch { /* no renderer: try a scanner PDF */ }
    const found = pdfImages(new Uint8Array(await file.arrayBuffer()))
    if (!found.length) throw new Error('NO_RENDER')
    return { gray: await grayOf(new Blob([found[Math.min(pageNo, found.length) - 1]], { type: 'image/jpeg' })), pages: found.length, name: file.name }
  }
  // Word: only when the sheet is a picture inside the file. A sheet drawn with Word shapes needs to be saved as PDF first.
  let zip
  try { zip = openZip(await file.arrayBuffer()) } catch { throw new Error('BAD_FILE') }
  const pics = []
  for (const n of zip.names.filter((x) => /^word\/media\/.+\.(png|jpe?g)$/i.test(x))) {
    const b = await zip.bytes(n)
    const bmp = await createImageBitmap(new Blob([b])).catch(() => null)
    if (bmp && Math.min(bmp.width, bmp.height) >= 900) pics.push({ b, area: bmp.width * bmp.height })
    bmp?.close?.()
  }
  if (!pics.length) throw new Error('DOCX_NO_PICTURE')
  pics.sort((a, c) => c.area - a.area)
  return { gray: await grayOf(new Blob([pics[0].b])), pages: 1, name: file.name }
}

// A picture that was copied or screenshotted (Win+Shift+S, Print Screen, "Copy image" in a browser or a chat app).
// From a paste event (Ctrl+V): the first image in `clipboardData`. Returns a File or null. Text and files that are not pictures are left alone.
export function imageFromPaste(data) {
  const list = Array.from(data?.items || [])
  for (const it of list) {
    if (it.kind === 'file' && /^image\//.test(it.type)) {
      const f = it.getAsFile()
      if (f) return pastedFile(f)
    }
  }
  const file = Array.from(data?.files || []).find((f) => /^image\//.test(f.type))
  return file ? pastedFile(file) : null
}
// From the Clipboard API (the "Paste from clipboard" button): `items` is what `navigator.clipboard.read()` gave. Returns a File or null.
export async function imageFromClipboardItems(items) {
  for (const it of items || []) {
    const type = (it.types || []).find((t) => /^image\//.test(t))
    if (type) return pastedFile(await it.getType(type))
  }
  return null
}
const pastedFile = (blob) => new File([blob], 'Pasted sheet.png', { type: blob.type || 'image/png' })

// Grey pixels to a PNG data URL (stored on the test, printed by the Print page).
export function grayToPng(g) {
  const cv = Object.assign(document.createElement('canvas'), { width: g.width, height: g.height })
  const ctx = cv.getContext('2d'), im = ctx.createImageData(g.width, g.height)
  for (let i = 0, j = 0; i < g.data.length; i++, j += 4) { im.data[j] = im.data[j + 1] = im.data[j + 2] = g.data[i]; im.data[j + 3] = 255 }
  ctx.putImageData(im, 0, 0)
  return cv.toDataURL('image/png')
}
