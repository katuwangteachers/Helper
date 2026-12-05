import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Modal from './Modal.jsx'
import Skeleton from './Skeleton.jsx'
import { useT } from './LangContext.jsx'
import { packUnits } from '../lib/printPages.js'
import './printPreview.css'

const MM = 96 / 25.4 // CSS pixels in a millimetre
const MARGIN = 8 // mm, all four sides of a sheet

const outerH = (el) => {
  const cs = getComputedStyle(el)
  return el.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0)
}

// Column widths of a table, measured on a learner row (never the heading rows: their cells span several columns), as percentages. Each sheet gets its own copy of the table,
// so without this the columns of a sheet with short names would shift away from the columns of the first sheet.
function colgroupOf(table) {
  const row = Array.from(table.tBodies).flatMap((b) => Array.from(b.rows)).find((r) => r.cells.length > 1 && !r.classList.contains('ecr-band'))
  if (!row) return null
  const ws = Array.from(row.cells).map((c) => c.getBoundingClientRect().width)
  const all = ws.reduce((a, b) => a + b, 0)
  if (!all) return null
  const cg = document.createElement('colgroup')
  ws.forEach((w) => { const c = document.createElement('col'); c.style.width = `${((w / all) * 100).toFixed(3)}%`; cg.appendChild(c) })
  return cg
}

// Measures the printable document (rendered at the real paper width) and returns one HTML string per sheet.
// Children of the root are walked in order: a table gives its headings and each of its rows, anything else is one block.
function paginate(root, capacity) {
  // ecrprev-s5: a root marked ecr-multi holds several documents (one per chosen sheet); each starts on a new sheet.
  if (root.classList.contains('ecr-multi')) return Array.from(root.children).flatMap((doc) => paginate(doc, capacity))
  const units = []
  const els = []
  const tables = []
  Array.from(root.children).forEach((el) => {
    if (el.tagName === 'TABLE') {
      const t = tables.length
      tables.push({ el, cols: colgroupOf(el) })
      if (el.tHead) { units.push({ kind: 'head', table: t, h: el.tHead.getBoundingClientRect().height }); els.push(el.tHead) }
      Array.from(el.tBodies).forEach((b) => Array.from(b.rows).forEach((tr) => {
        units.push({ kind: 'row', table: t, h: tr.getBoundingClientRect().height, band: tr.classList.contains('ecr-band') }); els.push(tr)
      }))
    } else {
      units.push({ kind: 'block', h: outerH(el), keep: el.getAttribute('data-keep') || '' }); els.push(el)
    }
  })
  return packUnits(units, capacity).map((pg) => {
    const shell = root.cloneNode(false)
    let openTable = -1
    let body = null
    pg.units.forEach((i, at) => {
      const u = units[i]
      if (u.kind === 'block') { openTable = -1; shell.appendChild(els[i].cloneNode(true)); return }
      if (openTable !== u.table) {
        openTable = u.table
        const t = tables[u.table].el.cloneNode(false)
        t.style.tableLayout = 'fixed'
        if (tables[u.table].cols) t.appendChild(tables[u.table].cols.cloneNode(true))
        const head = u.kind === 'head' ? els[i] : at === 0 && pg.repeat !== null ? els[pg.repeat] : null
        if (head) t.appendChild(head.cloneNode(true))
        body = document.createElement('tbody')
        t.appendChild(body)
        shell.appendChild(t)
      }
      if (u.kind === 'row') body.appendChild(els[i].cloneNode(true))
    })
    return shell.outerHTML
  })
}

function Sheet({ html, n, total, w, h, scale, print }) {
  const sheet = (
    <div className={`pp-sheet${print ? ' pp-print' : ''}`} style={{ width: `${w}mm`, height: `${print ? h - 1 : h}mm`, ...(print ? {} : { transform: `scale(${scale})` }) }}>
      <div className="pp-inner" dangerouslySetInnerHTML={{ __html: html }} />
      {total > 1 && <span className="pp-num">{n} / {total}</span>}
    </div>
  )
  if (print) return sheet
  return <div className="pp-slot" style={{ width: w * MM * scale, height: h * MM * scale }}>{sheet}</div>
}

// A print preview (ecrprev-s1): the sheets as they will come out of the printer, one after the other, before anything is printed.
// children = the printable document (for example <EcrPrint />). Its tables are cut into sheets; the headings repeat on each sheet.
// The sheets are always landscape on the chosen paper, the same as the printed class record has always been.
export default function PrintPreview({ title, paper, onClose, children, bar = null, version = '' }) {
  const tr = useT()
  const w = paper.h // landscape: the long side is the width
  const h = paper.w
  const [pages, setPages] = useState(null)
  const [fit, setFit] = useState(true)
  const [box, setBox] = useState(0)
  const [printing, setPrinting] = useState(false)
  const stage = useRef(null)
  const scroll = useRef(null)
  const capacity = Math.floor((h - 2 * MARGIN) * MM * 0.97) // 3% to spare: a row that just fits on screen may not on paper

  useLayoutEffect(() => {
    if (pages) return
    const root = stage.current?.firstElementChild
    if (root) setPages(paginate(root, capacity))
  }, [capacity, pages])

  // ecrprev-s5: when the document changes (another set of sheets chosen), measure and cut it again.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    setPages(null)
  }, [version])

  useEffect(() => {
    const el = scroll.current
    if (!el) return undefined
    const read = () => setBox(el.clientWidth)
    read()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null
    ro?.observe(el)
    window.addEventListener('resize', read)
    return () => { ro?.disconnect(); window.removeEventListener('resize', read) }
  }, [])

  useEffect(() => {
    if (!printing) return undefined
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    const id = setTimeout(() => { try { window.print() } catch { /* ignore */ } setPrinting(false) }, 150)
    return () => { clearTimeout(id); window.removeEventListener('afterprint', done) }
  }, [printing])

  const scale = fit && box ? Math.max(0.2, Math.min(1, (box - 28) / (w * MM))) : 1
  const count = pages ? pages.length : 0

  return (
    <Modal title={title} onClose={onClose} wide className="pp-modal">
      <div className="pp-bar">
        <span className="chip">{!pages ? tr('Preparing the preview...') : count === 1 ? tr('1 page') : tr('{n} pages').split('{n}').join(String(count))}</span>
        <span className="muted pp-paper">{paper.label.split(' (')[0]} · {tr('Landscape')}</span>
        {bar}
        <div className="seg pp-view" role="group" aria-label={tr('Size')}>
          <button type="button" className={fit ? 'on' : ''} aria-pressed={fit} onClick={() => setFit(true)}>{tr('Fit width')}</button>
          <button type="button" className={!fit ? 'on' : ''} aria-pressed={!fit} onClick={() => setFit(false)}>{tr('Actual size')}</button>
        </div>
      </div>
      <div className="pp-scroll" ref={scroll}>
        {pages ? pages.map((html, i) => <Sheet key={i} html={html} n={i + 1} total={count} w={w} h={h} scale={scale} />) : <Skeleton lines={5} label={tr('Preparing the preview...')} />}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Close')}</button>
        <button type="button" className="btn" disabled={!pages || printing} onClick={() => setPrinting(true)}>{tr('Print')}</button>
      </div>
      {!pages && createPortal(<div className="pp-stage" ref={stage} style={{ width: `${w - 2 * MARGIN}mm` }}>{children}</div>, document.body)}
      {printing && pages && createPortal(
        <div className="rep-print">
          <style>{`@page { size: ${w}mm ${h}mm; margin: 0; }`}</style>
          {pages.map((html, i) => <Sheet key={i} html={html} n={i + 1} total={count} w={w} h={h} print />)}
        </div>,
        document.body,
      )}
    </Modal>
  )
}
