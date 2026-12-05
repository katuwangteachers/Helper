import { useEffect, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import Skeleton from './Skeleton.jsx'
import { imageDataOf } from '../lib/scanLoad.js'
import { toGray, detectCorners, previewSheet } from '../lib/scan.js'
import { turnByBubbles } from '../lib/importSheet.js'
import { PAPERS } from '../lib/sheet.js'

const START = [[0.15, 0.1], [0.85, 0.1], [0.85, 0.9], [0.15, 0.9]]
const LABEL = ['1', '2', '3', '4']
const SNAP = 0.04 // a released handle jumps to a black square this close (fraction of the long side)

// s19b: drag four handles onto the four corner squares of the paper (go round the sheet). `blob` is the photo.
// onApply(points) gets the handles as fractions (0 to 1) of the picture width and height, and returns '' or a plain message.
// s19c: the black squares are looked for by themselves when the dialog opens (and again on "Find the corners"), a released
// handle snaps to the nearest square, and a small straightened, upright picture of the sheet follows the handles.
export default function CornerDialog({ name, blob, paper, custom = null, onApply, onClose }) {
  const tr = useT()
  const [view, setView] = useState(null) // { url, w, h }
  const [pts, setPts] = useState(START)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [auto, setAuto] = useState('looking') // looking | found | guessed | none
  const [flat, setFlat] = useState(null) // { turned } once the preview is drawn
  const drag = useRef(-1)
  const box = useRef(null)
  const cv = useRef(null)
  const gray = useRef(null) // grey pixels of the photo for detection and the preview
  const cands = useRef([]) // black squares as fractions
  const P = PAPERS.find((p) => p.value === paper) || PAPERS[0]

  const find = async () => {
    setAuto('looking')
    await new Promise((r) => setTimeout(r, 30)) // let "Looking..." show before the work starts
    const g = gray.current
    if (!g) return
    let d
    try { d = detectCorners(g, { papers: [P.value] }) } catch { d = { ok: false, cands: [] } }
    cands.current = (d.cands || []).map(([x, y]) => [x / g.width, y / g.height])
    if (d.ok) { setPts(d.corners.map(([x, y]) => [x / g.width, y / g.height])); setAuto(d.byPaper ? 'paper' : d.guessed ? 'guessed' : 'found'); setErr('') } else setAuto('none')
  }

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const img = await imageDataOf(blob, 1600)
        if (!live) return
        gray.current = toGray(img)
        const s = Math.min(1, 900 / Math.max(img.width, img.height))
        const w = Math.round(img.width * s), h = Math.round(img.height * s)
        const tmp = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height })
        tmp.getContext('2d').putImageData(img, 0, 0)
        const out = Object.assign(document.createElement('canvas'), { width: w, height: h })
        out.getContext('2d').drawImage(tmp, 0, 0, w, h)
        setView({ url: out.toDataURL('image/jpeg', 0.85), w, h })
        find()
      } catch { if (live) setErr(tr('This picture could not be shown.')) }
    })()
    return () => { live = false }
  }, [blob])

  // The flat, upright picture follows the handles (a short wait while they are being dragged).
  useEffect(() => {
    const g = gray.current
    if (!view || !g) return undefined
    const id = setTimeout(() => {
      const r = previewSheet(g, pts.map(([x, y]) => [x * g.width, y * g.height]), P, 3, custom ? (rect) => turnByBubbles(rect, custom, P.value) : null)
      const c = cv.current
      if (!c) return
      if (!r.ok) { c.width = 0; setFlat(null); return }
      const { rect } = r
      c.width = rect.width; c.height = rect.height
      const id2 = new ImageData(rect.width, rect.height)
      for (let i = 0, j = 0; i < rect.data.length; i++, j += 4) { id2.data[j] = id2.data[j + 1] = id2.data[j + 2] = rect.data[i]; id2.data[j + 3] = 255 }
      c.getContext('2d').putImageData(id2, 0, 0)
      setFlat({ turned: r.turned })
    }, 160)
    return () => clearTimeout(id)
  }, [pts, view])

  const at = (e) => {
    const r = box.current.getBoundingClientRect()
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
  }
  const move = (e) => { if (drag.current >= 0) { const p = at(e); setPts((all) => all.map((q, i) => (i === drag.current ? p : q))); setErr('') } }
  // A released handle jumps onto the black square next to it (if there is one close by).
  const drop = () => {
    const i = drag.current
    drag.current = -1
    if (i < 0 || !view) return
    setPts((all) => {
      let best = null, bd = SNAP
      for (const c of cands.current) {
        const d = Math.hypot((c[0] - all[i][0]) * view.w, (c[1] - all[i][1]) * view.h) / Math.max(view.w, view.h)
        if (d < bd && !all.some((q, k) => k !== i && Math.hypot((q[0] - c[0]) * view.w, (q[1] - c[1]) * view.h) < 6)) { bd = d; best = c }
      }
      return best ? all.map((q, k) => (k === i ? best : q)) : all
    })
  }
  const key = (e, i) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d) return
    e.preventDefault()
    const step = e.shiftKey ? 0.02 : 0.004
    setPts((all) => all.map((q, k) => (k === i ? [Math.min(1, Math.max(0, q[0] + d[0] * step)), Math.min(1, Math.max(0, q[1] + d[1] * step))] : q)))
  }
  const go = async () => {
    setBusy(true)
    const m = await onApply(pts)
    setBusy(false)
    if (m) setErr(m); else onClose()
  }
  const note = {
    looking: 'Looking for the black corner squares…',
    found: 'The four corner squares were found by themselves. Check that each circle sits on a square, then press Use these corners.',
    guessed: 'Only three squares were found. The fourth circle is a guess: drag it onto its square.',
    paper: 'The squares were not clear, so the edges of the paper were used. Check that each circle sits on a square, then press Use these corners.',
    none: 'The squares were not found by themselves. Drag each circle onto its square by hand.',
  }[auto]

  return (
    <Modal title={tr('Place the corners')} onClose={onClose} wide>
      <p className="muted">{tr('Drag each numbered circle onto a black corner square of the answer sheet. Go round the sheet (1, 2, 3, 4). Arrow keys nudge the circle you picked; hold Shift for bigger steps.')} <span title={name}>{name}</span></p>
      {!view ? (err ? <p className="muted">{tr(err)}</p> : <Skeleton block label={tr('Loading the picture...')} />) : (
        <>
          <p className={`corner-note ${auto}`} role="status">{tr(note)}</p>
          <div className="corner-wrap">
            <div className="corner-box" ref={box} style={{ '--ar': view.w / view.h, aspectRatio: `${view.w} / ${view.h}` }}
              onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
              <img src={view.url} alt={tr('The photo of the answer sheet')} draggable={false} />
              <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="corner-line" aria-hidden="true">
                <polygon points={pts.map((p) => p.join(',')).join(' ')} vectorEffect="non-scaling-stroke" />
              </svg>
              {pts.map((p, i) => (
                <button type="button" key={i} className="corner-h" style={{ left: `${p[0] * 100}%`, top: `${p[1] * 100}%` }} aria-label={`${tr('Corner')} ${LABEL[i]}`}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = i; e.preventDefault() }}
                  onKeyDown={(e) => key(e, i)}>{LABEL[i]}</button>
              ))}
            </div>
            <figure className="corner-flat">
              <canvas ref={cv} aria-label={tr('The sheet straightened and upright')} />
              <figcaption className="muted">{flat ? tr(flat.turned ? 'Straightened and turned upright' : 'Straightened') : tr('Move the circles onto the squares to see the sheet straightened.')}</figcaption>
            </figure>
          </div>
        </>
      )}
      {err && view && <p className="error" role="alert">{tr(err)}</p>}
      <div className="modal-foot">
        <button type="button" className="ghost" onClick={() => { setPts(START); setAuto('none') }}>{tr('Reset')}</button>
        <button type="button" className="ghost" disabled={!view || auto === 'looking'} onClick={find}>{tr('Find the corners')}</button>
        <button type="button" className="btn" disabled={!view || busy} onClick={go}>{tr(busy ? 'Straightening…' : 'Use these corners')}</button>
      </div>
    </Modal>
  )
}
