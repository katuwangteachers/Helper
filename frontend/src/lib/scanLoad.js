// Browser side of scanning (s15): turn a chosen file (photo, scan or scanner PDF) into pixels for scanSheet().
import { pdfImages } from './scan.js'

// Photos and scans. A PDF is opened by pulling out its JPEG pages (what scanners write); other PDFs are refused in plain words.
export async function sourcesOf(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  if (!isPdf) return [{ name: file.name, blob: file }]
  const found = pdfImages(new Uint8Array(await file.arrayBuffer()))
  if (!found.length) throw new Error('NO_PDF_IMAGES')
  return found.map((b, i) => ({ name: `${file.name} (page ${i + 1})`, blob: new Blob([b], { type: 'image/jpeg' }) }))
}

// RGBA pixels of a picture, at most `maxSide` on the long side. The phone's own rotation (EXIF) is respected.
export async function imageDataOf(blob, maxSide = 3200) {
  const bmp = await createImageBitmap(blob)
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s))
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  return ctx.getImageData(0, 0, w, h)
}
