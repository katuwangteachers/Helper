import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Modal from './Modal.jsx'
import BusyMark from './BusyMark.jsx'
import { useT } from './LangContext.jsx'
import { getMeta, setMeta } from '../db/db.js'
import { PAPERS, ARRANGEMENTS, pageGeometry, chunkPages } from '../lib/sheet.js'
import { renderPicUrl } from '../lib/sheetPics.js'
import { printItems, fitBox, cleanCheckedPrint } from '../lib/checkedPrint.js'
import './printPreview.css'
import './checkedPrint.css'

const MM = 96 / 25.4

function PageBox({ group, geo, made, keyOf, print = false, scale = 1 }) {
  const tr = useT()
  const h = print ? geo.pageH - 0.5 : geo.pageH
  return (
    <div className="cp-page" style={{ width: `${geo.pageW}mm`, height: `${h}mm`, ...(print ? {} : { transform: `scale(${scale})` }) }}>
      {group.map((it, i) => {
        const m = made.get(keyOf(it)), c = geo.cells[i]
        if (!m) return <span key={i} className="cp-wait" style={{ left: `${c.x}mm`, top: `${c.y}mm`, width: `${geo.sheetW * c.s}mm`, height: `${geo.sheetH * c.s}mm` }}>…</span>
        const b = fitBox(c, geo.sheetW, geo.sheetH, m.w, m.h)
        return <img key={i} src={m.url} alt={tr('Checked answer sheet')} style={{ left: `${b.x}mm`, top: `${b.y}mm`, width: `${b.w}mm`, height: `${b.h}mm` }} />
      })}
      {geo.cuts.length > 0 && (
        <svg className="cp-cuts" viewBox={`0 0 ${geo.pageW} ${geo.pageH}`} preserveAspectRatio="none" aria-hidden="true">
          {geo.cuts.map((l, i) => <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#999" strokeWidth="0.25" strokeDasharray="2 1.5" />)}
        </svg>
      )}
    </div>
  )
}

// checkprint S1: a print preview of the checked answer sheets (the saved pictures with their rings and score), 1, 2 or 4 sheets on a page.
// list = the checked sheet records in class order, pics = the saved pictures of the test, selId = the learner open in the viewer.
export default function CheckedPrintDialog({ test, list, pics, selId = '', onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [opt, setOpt] = useState(() => cleanCheckedPrint(null))
  const [who, setWho] = useState('all') // 'all' | 'one'
  const [tick, setTick] = useState(0)
  const [box, setBox] = useState(0)
  const [printing, setPrinting] = useState(false)
  const cache = useRef(new Map())
  const scroll = useRef(null)

  useEffect(() => { // start from the last choice, or from the paper of the Print page
    let live = true
    Promise.all([getMeta('checkedPrint'), getMeta('printSettings')]).then(([saved, ps]) => { if (live) setOpt(cleanCheckedPrint(saved, ps?.paper)) }).catch(() => {})
    return () => { live = false }
  }, [])
  const change = (patch) => { const next = cleanCheckedPrint({ ...opt, ...patch }); setOpt(next); setMeta('checkedPrint', next).catch(() => {}) }

  const geo = useMemo(() => pageGeometry({ paper: opt.paper, arrange: opt.arrange }), [opt.paper, opt.arrange])
  const items = useMemo(() => printItems({ list, pics, ids: who === 'one' && selId ? new Set([selId]) : null }), [list, pics, who, selId])
  const keyOf = (it) => `${it.pic.id}|${it.rec.id}|${opt.rings ? 1 : 0}${opt.score ? 1 : 0}`
  const made = cache.current
  const ready = items.length > 0 && items.every((it) => made.has(keyOf(it)))
  const done = items.filter((it) => made.has(keyOf(it))).length
  const groups = useMemo(() => chunkPages(items, geo.perPage), [items, geo.perPage])
  const withPic = new Set((pics || []).map((p) => p.learnerId))
  const noPic = (list || []).filter((r) => !withPic.has(r.learnerId)).length

  useEffect(() => { // draw each picture once for the chosen look
    let live = true
    ;(async () => {
      for (const it of items) {
        const k = keyOf(it)
        if (cache.current.has(k)) continue
        let m = null
        try { m = await renderPicUrl(it.pic, it.rec, test, { rings: opt.rings, score: opt.score }) } catch { m = null }
        if (!live) return
        cache.current.set(k, m)
        setTick((n) => n + 1)
      }
    })()
    return () => { live = false }
  }, [items, opt.rings, opt.score, test]) // eslint-disable-line react-hooks/exhaustive-deps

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
    const end = () => setPrinting(false)
    window.addEventListener('afterprint', end)
    const id = setTimeout(() => { try { window.print() } catch { /* ignore */ } setPrinting(false) }, 150)
    return () => { clearTimeout(id); window.removeEventListener('afterprint', end) }
  }, [printing])

  const scale = box ? Math.max(0.2, Math.min(1, (box - 28) / (geo.pageW * MM))) : 1
  const orient = geo.pageW > geo.pageH ? tr('Landscape') : tr('Portrait')

  return (
    <Modal title={tr('Print preview')} onClose={onClose} wide className="pp-modal">
      <div className="pp-bar cp-bar">
        <span className="chip">{fmt(items.length === 1 ? '{n} sheet' : '{n} sheets', { n: items.length })} · {fmt(groups.length === 1 ? '{n} page' : '{n} pages', { n: groups.length })}</span>
        <div className="cp-field">
          <span>{tr('Sheets on a page')}</span>
          <div className="seg" role="group" aria-label={tr('Sheets on a page')}>
            {ARRANGEMENTS.map((a) => {
              const n = a.cols * a.rows
              return <button type="button" key={a.value} className={opt.arrange === a.value ? 'on' : ''} aria-pressed={opt.arrange === a.value} title={tr(a.label)} onClick={() => change({ arrange: a.value })}>{n}</button>
            })}
          </div>
        </div>
        <label className="cp-field">
          <span>{tr('Paper size')}</span>
          <select value={opt.paper} onChange={(e) => change({ paper: e.target.value })}>{PAPERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
        </label>
        <div className="cp-field">
          <span>{tr('Print')}</span>
          <div className="seg" role="group" aria-label={tr('Print')}>
            <button type="button" className={who === 'all' ? 'on' : ''} aria-pressed={who === 'all'} onClick={() => setWho('all')}>{tr('All checked sheets')}</button>
            <button type="button" className={who === 'one' ? 'on' : ''} aria-pressed={who === 'one'} disabled={!selId} onClick={() => setWho('one')}>{tr('This learner only')}</button>
          </div>
        </div>
        <label className="cp-check"><input type="checkbox" checked={opt.rings} onChange={(e) => change({ rings: e.target.checked })} /> {tr('Show the rings')}</label>
        <label className="cp-check"><input type="checkbox" checked={opt.score} onChange={(e) => change({ score: e.target.checked })} /> {tr('Show the score')}</label>
      </div>
      <p className="muted cp-note">
        {geo.perPage === 1 ? fmt('One sheet on each {paper} page.', { paper: PAPERS.find((p) => p.value === opt.paper).label.split(' (')[0] })
          : fmt('Each sheet is shrunk to {p}% and the page is turned {o}. Print, then cut along the dashed lines. Set Scale to 100%.', { p: Math.round(geo.scale * 100), o: orient.toLowerCase() })}
        {noPic > 0 ? ` ${fmt(noPic === 1 ? '{n} checked sheet has no picture and is left out.' : '{n} checked sheets have no picture and are left out.', { n: noPic })}` : ''}
      </p>
      <div className="pp-scroll" ref={scroll}>
        {!items.length ? <p className="muted">{tr('There are no pictures to print yet. Check the papers and press Save scores to keep their pictures.')}</p>
          : groups.map((g, i) => (
            <div key={i} className="pp-slot" style={{ width: geo.pageW * MM * scale, height: geo.pageH * MM * scale }}>
              <PageBox group={g} geo={geo} made={made} keyOf={keyOf} scale={scale} />
            </div>
          ))}
      </div>
      {items.length > 0 && !ready && <div className="check-progress" role="status"><BusyMark label="" size={22} /><span>{fmt('Preparing the pictures… {a} of {b}', { a: done, b: items.length })}</span></div>}
      <div className="modal-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Close')}</button>
        <button type="button" className="btn" disabled={!ready || printing} onClick={() => setPrinting(true)}>{tr('Print')}</button>
      </div>
      {printing && ready && createPortal(
        <div className="cp-print">
          <style>{`@page { size: ${geo.pageW}mm ${geo.pageH}mm; margin: 0; }`}</style>
          {groups.map((g, i) => <PageBox key={i} group={g} geo={geo} made={made} keyOf={keyOf} print />)}
        </div>,
        document.body,
      )}
    </Modal>
  )
}
