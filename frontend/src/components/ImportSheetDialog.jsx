import { useEffect, useRef, useState } from 'react'
import { useT, useLang } from './LangContext.jsx'
import PhoneLinkDialog from './PhoneLinkDialog.jsx'
import { Icon } from './Icons.jsx'
import './importSheet.css'
import { usePhoneLink } from '../lib/usePhoneLink.js'
import { PAPERS } from '../lib/sheet.js'
import { warpGray } from '../lib/scan.js'
import { analyseImport, adaptParts, stampPage, boxedPage, layoutInMm, customFrom, customStale, sheetSummary, kindLabel, flattenPhoto, rotateGray } from '../lib/importSheet.js'
import { loadSheetFile, grayToPng, imageFromPaste, imageFromClipboardItems } from '../lib/importLoad.js'

const ERR = {
  NO_IMAGE: 'There is no picture on the clipboard. Take a screenshot (Win + Shift + S), then paste it here.',
  NO_CLIPBOARD: 'This browser did not allow reading the clipboard. Click here and press Ctrl + V instead.',
  NO_RENDER: 'This PDF could not be opened here. Save the page as a PNG or JPG picture and add that.',
  DOCX_NO_PICTURE: 'This Word file has no page picture in it. In Word choose File, Save as, PDF, then add the PDF.',
  BAD_FILE: 'This file could not be read.',
}

// Import an answer sheet made in another app (s40). Picture, PDF or Word -> bubbles found and numbered -> the page is set one of three ways:
//   'boxes'   the page already has the Katuwang black boxes: they are found and set, and the sheet is read by them (most reliable)
//   'stamped' the page has none: the boxes are added for printing
//   'lattice' no boxes at all: the sheet is read by lining up its bubbles
// The result is saved on the test as `customSheet`.
export default function ImportSheetDialog({ test, onChange, onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const { lang } = useLang()
  const [raw, setRaw] = useState(null) // { gray, name }: the page as it came in
  const [photo, setPhoto] = useState(false) // a photo of the paper (straighten it first). On for pictures from the phone.
  const [turn, setTurn] = useState(0) // quarter turns the teacher added
  const [view, setView] = useState(null) // { page (grey, what is analysed and stamped), an, flatFail }
  const [order, setOrder] = useState('down')
  const [start, setStart] = useState(1)
  const [paper, setPaper] = useState('a4')
  const [kind, setKind] = useState('stamped')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(null)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [replacing, setReplacing] = useState(false) // a sheet is already saved: show it first, and only show the import steps when the teacher wants another
  const cv = useRef(null)
  const fileInput = useRef(null)
  const cs = test.customSheet
  const an = view?.an
  const file = view ? { gray: view.page, name: raw?.name || '' } : null

  // A picture from this computer or the phone. Phone pictures are photos: they are straightened.
  const choose = async (f, fromPhone = false) => {
    if (!f) return
    setErr(''); setDone(null); setBusy(true)
    try {
      const loaded = await loadSheetFile(f)
      setTurn(0); setPhoto(fromPhone); setRaw({ gray: loaded.gray, name: loaded.name })
    } catch (e) { setErr(ERR[e.message] ? tr(ERR[e.message]) : tr('This file could not be read.')); setRaw(null); setView(null) }
    setBusy(false)
  }
  // A pasted picture (Ctrl + V anywhere in the dialog) or the clipboard button. A screenshot is flat, so it is not straightened.
  const chooseRef = useRef(null); chooseRef.current = choose // the paste listener below always calls the latest one
  const picking = !done && (!cs || replacing || raw) // the import steps are showing (not the summary of a saved sheet)
  useEffect(() => {
    if (!picking) return undefined
    const onPaste = (e) => {
      const f = imageFromPaste(e.clipboardData)
      if (!f) return // text pasted into a box is left alone
      e.preventDefault()
      chooseRef.current(f, false)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [picking]) // eslint-disable-line
  const pasteButton = async () => {
    setErr(''); setDone(null)
    try {
      if (!navigator.clipboard?.read) throw new Error('NO_CLIPBOARD')
      const f = await imageFromClipboardItems(await navigator.clipboard.read())
      if (!f) throw new Error('NO_IMAGE')
      await chooseRef.current(f, false)
    } catch (e) { setErr(tr(ERR[e.message] ? ERR[e.message] : ERR.NO_CLIPBOARD)) } // a refused permission has its own error name: say what to do instead
  }
  const phone = usePhoneLink({ open: phoneOpen, lang, onFiles: (fs) => { if (fs[0]) { choose(fs[0], true); setPhoneOpen(false) } } }) // the latest picture from the phone is the one used

  // Read the page again whenever the picture, the straightening, the turn or the numbering changes.
  useEffect(() => {
    if (!raw) return
    let g = raw.gray, flatFail = false
    if (photo) { const f = flattenPhoto(g); if (f.ok) g = f.gray; else flatFail = true }
    g = rotateGray(g, turn)
    const a = analyseImport(g, test, { order, start: Math.max(1, Number(start) || 1) })
    setView({ page: g, an: a, flatFail })
    const pp = a.boxes?.paper || a.page
    if (pp) setPaper(pp) // boxes found: the paper is the one they say
    // boxes found: set them and read by them. None: add them (a choice of 'boxes' from an earlier picture is dropped).
    setKind((k) => (a.ok && a.boxes ? 'boxes' : k === 'boxes' ? 'stamped' : k))
    if (!a.ok) setErr(a.reason); else setErr('')
  }, [raw, photo, turn, order, start]) // eslint-disable-line

  // preview: the page small, a green number at the first bubble of every item the test needs, grey for items it does not
  useEffect(() => {
    const c = cv.current
    if (!c || !file || !an?.ok || an.mode !== 'plain') return
    const g = file.gray, w = 520, s = w / g.width, h = Math.round(g.height * s)
    c.width = w; c.height = h
    const ctx = c.getContext('2d'), im = ctx.createImageData(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = g.data[Math.min(g.height - 1, Math.floor(y / s)) * g.width + Math.min(g.width - 1, Math.floor(x / s))], i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255 }
    ctx.putImageData(im, 0, 0)
    const total = Math.max(an.items.length, test.parts.reduce((n, p) => n + (Number(p.count) || 0), 0)) // the test follows the sheet, so every item found is one of its items
    if (an.boxes) { // the black boxes that were found: blue outline, dashed where one was worked out and not seen
      const side = Math.max(7, an.boxes.size * s * 1.5)
      ctx.lineWidth = 2
      for (const m of an.boxes.marks) { ctx.strokeStyle = '#2563eb'; ctx.setLineDash(m.found ? [] : [3, 3]); ctx.strokeRect(m.x * s - side / 2, m.y * s - side / 2, side, side) }
      ctx.setLineDash([])
    }
    ctx.font = 'bold 11px sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right'
    for (const it of an.items) {
      const b = it.bubbles[0], ok = it.n <= total
      ctx.strokeStyle = ok ? '#1a8f4a' : '#999'; ctx.lineWidth = 1.4
      for (const q of it.bubbles) { ctx.beginPath(); ctx.arc(q.x * s, q.y * s, Math.max(3, an.rPx * s), 0, 6.3); ctx.stroke() }
      ctx.fillStyle = ok ? '#1a8f4a' : '#777'
      ctx.fillText(String(it.n), b.x * s - an.rPx * s - 3, b.y * s)
    }
  }, [file, an]) // eslint-disable-line

  const save = () => {
    if (!an?.ok || an.mode !== 'plain') return
    setBusy(true)
    try {
      const P = PAPERS.find((p) => p.value === (kind === 'boxes' && an.boxes ? an.boxes.paper : paper)) || PAPERS[0]
      let image, H
      if (kind === 'boxes' && an.boxes) { const bp = boxedPage(file.gray, { ...an.boxes, paper: P.value }, { pxmm: 8 }); H = bp.H; image = grayToPng(bp.raster) } // the page's own boxes line it up
      else if (kind === 'stamped') { const st = stampPage(file.gray, P.value, { pxmm: 8 }); H = st.H; image = grayToPng(st.raster) } else {
        const k = P.w / file.gray.width; H = [k, 0, 0, 0, k, 0, 0, 0, 1]
        image = grayToPng(warpGray(file.gray, H, P.w, P.h, 5))
      }
      const adapted = adaptParts(test, an.items) // the test gets as many items (and choices) as the sheet has
      const t2 = { ...test, parts: adapted.parts }
      const fit = layoutInMm(an.items, an.rPx, H, t2)
      if (!fit.bubbles.length) throw new Error('empty')
      onChange({ ...(adapted.changed ? { parts: adapted.parts } : {}), customSheet: customFrom({ kind, paper: P.value, name: file.name.replace(/\.[^.]+$/, ''), fit, image, test: t2, info: { order, start: Math.max(1, Number(start) || 1), choices: adapted.choices, items: an.items.length } }) })
      setDone({ kind, issues: fit.issues, count: adapted.count, changed: adapted.changed, choices: adapted.choices })
    } catch { setErr(tr('The sheet could not be saved. Try another file.')) }
    setBusy(false)
  }

  const canLattice = !!an?.page || !!an?.boxes // the page is a normal paper size, so it can be read as it is
  const adapt = an?.ok ? adaptParts(test, an.items) : null
  const need = adapt ? adapt.count : test.parts.reduce((n, p) => n + (Number(p.count) || 0), 0)
  const loaded = !!(an?.ok && an.mode === 'plain')
  return (
    <div className="import-sheet">
      {cs && !done && !replacing && !raw && (() => {
        const sm = sheetSummary(cs), P = PAPERS.find((x) => x.value === cs.paper)
        const row = (k, v) => <div className="imp-row"><dt>{tr(k)}</dt><dd>{v}</dd></div>
        return (
          <section className="imp-detail">
            <div className="imp-detail-pic">{cs.image ? <img src={cs.image} alt={tr('The imported answer sheet')} /> : <span className="muted">{tr('No picture saved')}</span>}</div>
            <div className="imp-detail-info">
              <h4 className="imp-h">{cs.name || tr('(no name)')}</h4>
              <dl className="imp-list">
                {row('How it is used', tr(kindLabel(cs)))}
                {row('Paper', P ? tr(P.label) : cs.paper)}
                {row('Items on the sheet', sm.items)}
                {row('Choices per item', sm.choices)}
                {sm.order && row('Numbered', sm.order === 'across' ? tr('Across each row') : tr('Down each column, then the next column'))}
                {sm.order && row('First item is number', sm.start)}
                {row('The test has', `${need} ${tr('items')}`)}
                {cs.made && row('Imported on', new Date(cs.made).toLocaleDateString())}
              </dl>
              {customStale(test) && <p className="print-warn">{tr('The parts of the test changed after this sheet was imported. Import it again so the items line up.')}</p>}
              <div className="modal-foot">
                <button type="button" className="btn secondary" onClick={() => onChange({ customSheet: null })}>{tr('Use the Katuwang sheet instead')}</button>
                <button type="button" className="btn secondary" onClick={onClose}>{tr('Close')}</button>
                <button type="button" className="btn" onClick={() => setReplacing(true)}>{tr('Import another sheet')}</button>
              </div>
            </div>
          </section>
        )
      })()}

      {cs && !done && (replacing || raw) && (
        <div className="imp-current">
          <span className="imp-current-ico"><Icon name="tick" size={18} /></span>
          <div className="imp-current-text">
            <strong>{tr('Imported sheet')}: {cs.name || tr('(no name)')}</strong>
            <span className="muted">{tr(kindLabel(cs))}</span>
            {customStale(test) && <span className="imp-stale">{tr('The parts of the test changed after this sheet was imported. Import it again so the items line up.')}</span>}
          </div>
          <button type="button" className="btn secondary" onClick={() => onChange({ customSheet: null })}>{tr('Use the Katuwang sheet instead')}</button>
        </div>
      )}

      {!done && (!cs || replacing || raw) && (
        <>
          <p className="muted imp-intro">{tr('Add the blank answer sheet from another app. The bubbles are found and numbered here. Import a blank sheet, not an answered one.')}</p>
          <div className="imp-sources">
            <button type="button" className="imp-source" disabled={busy} onClick={() => fileInput.current?.click()}>
              <span className="imp-source-ico"><Icon name="upload" size={22} /></span>
              <span className="imp-source-text"><strong>{tr('From this computer')}</strong><span>{tr('Picture, PDF or Word file')}</span></span>
            </button>
            <button type="button" className="imp-source" disabled={busy} onClick={() => setPhoneOpen(true)}>
              <span className="imp-source-ico"><Icon name="phone" size={22} /></span>
              <span className="imp-source-text"><strong>{tr('From my phone')}</strong><span>{phone.connected ? tr('Connected. Take a picture of the sheet.') : tr('Take a picture of the sheet')}</span></span>
              {phone.connected && <span className="imp-dot" aria-hidden="true" />}
            </button>
            <button type="button" className="imp-source" disabled={busy} onClick={pasteButton}>
              <span className="imp-source-ico"><Icon name="paste" size={22} /></span>
              <span className="imp-source-text"><strong>{tr('Paste from clipboard')}</strong><span>{tr('Screenshot the sheet, then press Ctrl + V')}</span></span>
            </button>
            <input ref={fileInput} type="file" accept="image/*,.pdf,.docx" hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          {busy && <p className="muted imp-status" role="status">{tr('Working…')}</p>}
          {err && <p className="error imp-status" role="alert">{err}</p>}
        </>
      )}

      {loaded && !done && (
        <section className="imp-review">
          <div className="imp-stats">
            <span className="chip"><b>{an.items.length}</b> {tr('items found')}</span>
            <span className="chip">{adapt?.changed ? tr('The test will be set to') : tr('The test needs')} <b>{need}</b> {adapt?.changed ? tr('items') : ''}</span>
          </div>
          {an.flags.map((f, i) => <p key={i} className="print-warn">{tr(f)}</p>)}
          <div className="imp-grid">
            <div className="imp-preview">
              <canvas ref={cv} aria-label={tr('Preview of the sheet with the item numbers')} />
              <p className="muted">{tr('Green numbers are the items of this test.')}</p>
            </div>
            <div className="imp-options">
              <h4 className="imp-h">{tr('Check the numbers')}</h4>
              <p className="muted">{tr('Item 1 should be first and the numbers should follow the sheet. If not, change how the items are numbered.')}</p>
              <label className="field"><span className="field-label">{tr('Number the items')}</span>
                <select value={order} onChange={(e) => setOrder(e.target.value)}>
                  <option value="down">{tr('Down each column, then the next column')}</option>
                  <option value="across">{tr('Across each row')}</option>
                </select>
              </label>
              <div className="imp-two">
                <label className="field"><span className="field-label">{tr('First item is number')}</span>
                  <input type="number" min="1" max="100" value={start} onChange={(e) => setStart(e.target.value)} />
                </label>
                <label className="field"><span className="field-label">{tr('Paper')}</span>
                  <select value={paper} disabled={kind === 'boxes' && !!an.boxes} onChange={(e) => setPaper(e.target.value)}>{PAPERS.map((p) => <option key={p.value} value={p.value}>{tr(p.label)}</option>)}</select>
                </label>
              </div>
              <label className="check imp-check"><input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} /> {tr('This is a photo of the paper (straighten it)')}</label>
              {view?.flatFail && <p className="print-warn">{tr('The edges of the paper were not clear, so the photo was used as it is. Put the sheet on a dark table with the whole page in view.')}</p>}
              <button type="button" className="btn secondary imp-turn" onClick={() => setTurn((t) => (t + 2) % 4)}>{tr('Turn the sheet upside down')}</button>

              <h4 className="imp-h">{an.ownSheet ? tr('This sheet already has black boxes. What should Katuwang do?') : tr('No black boxes were found. What should Katuwang do?')}</h4>
              <div className="imp-choices" role="radiogroup">
                {an.boxes
                  ? (
                    <label className={`imp-choice${kind === 'boxes' ? ' on' : ''}`}>
                      <input type="radio" name="imp-kind" checked={kind === 'boxes'} onChange={() => setKind('boxes')} />
                      <span><strong>{tr('Use the black boxes on this sheet')}</strong><em>{fmt('{n} of 6 boxes found, shown in blue. Most reliable', { n: an.boxes.found })}</em></span>
                    </label>
                  ) : (
                    <label className={`imp-choice${kind === 'stamped' ? ' on' : ''}`}>
                      <input type="radio" name="imp-kind" checked={kind === 'stamped'} onChange={() => setKind('stamped')} />
                      <span><strong>{tr('Add the black boxes and print this copy')}</strong><em>{tr('Most reliable')}</em></span>
                    </label>
                  )}
                <label className={`imp-choice${kind === 'lattice' ? ' on' : ''}${canLattice ? '' : ' off'}`}>
                  <input type="radio" name="imp-kind" checked={kind === 'lattice'} disabled={!canLattice} onChange={() => setKind('lattice')} />
                  <span><strong>{tr('Read it as it is, with no boxes')}</strong><em>{canLattice ? tr('For scans and straight photos') : tr('Needs an A4, Letter or Long page')}</em></span>
                </label>
              </div>
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
            <button type="button" className="btn" disabled={busy || !an.items.length} onClick={save}>{tr('Use this sheet')}</button>
          </div>
        </section>
      )}

      {done && (
        <div className="imp-done">
          <span className="imp-done-ico"><Icon name="tick" size={22} /></span>
          <div>
            {done.kind === 'boxes'
              ? <><strong>{tr('Black boxes found and set.')}</strong><p className="muted">{tr('The boxes on this sheet line up every paper when it is checked, like a Katuwang sheet. Print this copy from the Print page and let learners shade on it. Photos and scans are read by the boxes, in any position.')}</p></>
              : done.kind === 'stamped'
              ? <><strong>{tr('Black boxes were added.')}</strong><p className="muted">{tr('This copy is for printing. Print it from the Print page and let learners shade on it. The original sheet has no boxes, so the checker cannot read it.')}</p></>
              : <><strong>{tr('Saved.')}</strong><p className="muted">{tr('Papers on this sheet are read by their bubbles. You will choose whose paper it is when you check.')}</p></>}
            {done.changed && <p className="muted">{fmt('The test was set to {n} items to match this sheet.', { n: done.count })}</p>}
            {done.issues.map((m, i) => <p key={i} className="print-warn">{m}</p>)}
          </div>
          <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>{tr('Done')}</button></div>
        </div>
      )}
      {phoneOpen && <PhoneLinkDialog link={phone} onClose={() => setPhoneOpen(false)} />}
    </div>
  )
}
