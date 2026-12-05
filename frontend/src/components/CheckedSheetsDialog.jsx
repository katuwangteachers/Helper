import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Modal from './Modal.jsx'
import BusyMark from './BusyMark.jsx'
import { useT } from './LangContext.jsx'
import { learnerName, sortLearners } from '../lib/classes.js'
import { getMeta } from '../db/db.js'
import { listPics, saveScoreRecord, deleteScoreRecord, deletePic } from '../lib/scoreStore.js'
import { fixAnswer, tagsOf, reviewed } from '../lib/sheetFix.js'
import { buildSheet, cleanPrint } from '../lib/sheet.js'
import { useLock } from './ReadOnly.jsx'
import CheckedPrintDialog from './CheckedPrintDialog.jsx'
import { sheetRecords, itemRows, tally, ringsOf, drawRings, drawScore, loadImage, renderPicBytes, SAVE_PX } from '../lib/sheetPics.js'
import { checkedRows, checkedImagesZip, checkedZipName } from '../lib/checkedXlsx.js'
import { testName } from '../lib/tests.js'
import '../pages/checkPage.css'
import './sheetsDialog.css'


// sheets S1: review the sheets that were checked and saved - the picture with its rings, the answer read for every item, the score -
// and save them all in an Excel file. Opens from Check and from Results. `records` = the saved scores of the test.
export default function CheckedSheetsDialog({ school, test, cls, learners, records, onClose, onChange = () => {}, startId = '' }) {
  const tr = useT()
  const { on: ro } = useLock()
  const [recs, setRecs] = useState(records) // the saved scores; a fix or a delete here updates them and tells the page
  const [fixN, setFixN] = useState(0)
  const [askDel, setAskDel] = useState(false)
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [pics, setPics] = useState(null) // null = still loading
  const [sel, setSel] = useState(startId)
  const [page, setPage] = useState(1)
  const [rings, setRings] = useState(true)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [printOpen, setPrintOpen] = useState(false) // checkprint S1: the print preview, 1, 2 or 4 sheets on a page
  const cv = useRef(null)

  useEffect(() => { let live = true; listPics(test.id).then((p) => live && setPics(p)).catch(() => live && setPics([])); return () => { live = false } }, [test.id])
  const people = useMemo(() => new Map(learners.map((l) => [l.id, l])), [learners])
  const list = useMemo(() => {
    const order = sortLearners(learners, true).map((l) => l.id)
    return sheetRecords(recs).filter((r) => people.has(r.learnerId)).sort((a, b) => order.indexOf(a.learnerId) - order.indexOf(b.learnerId))
  }, [recs, learners, people])
  const rec = list.find((r) => r.learnerId === sel) || list[0] || null
  const mine = useMemo(() => (pics || []).filter((p) => rec && p.learnerId === rec.learnerId).sort((a, b) => a.page - b.page), [pics, rec])
  const pic = mine.find((p) => p.page === page) || mine[0] || null
  const rows = rec ? itemRows(test, rec) : []
  const t = tally(rows)
  const at = rec ? list.findIndex((r) => r.id === rec.id) : -1
  useEffect(() => { setPage(1); setFixN(0); setAskDel(false) }, [rec?.id])
  const commit = (next) => { setRecs(next); onChange(next) }
  // item -> page of the sheet it is printed on (the saved pictures know it too, but a sheet may have none)
  const pageOf = async () => {
    try {
      const lay = buildSheet({ school, test, cls, opts: cleanPrint(await getMeta('printSettings')), set: rec?.set || '' }), m = {}
      lay.pages.forEach((pg, i) => pg.bubbles.forEach((b) => { m[b.n] = i + 1 }))
      return (n) => m[n] || 1
    } catch { return () => 1 }
  }
  const fix = async (n, tag) => {
    if (ro || !rec) return
    setNote('')
    try {
      const next = fixAnswer(test, rec, n, tag, await pageOf())
      await saveScoreRecord(next); commit(recs.map((r) => (r.id === next.id ? next : r))); setFixN(0)
    } catch { setNote(tr('The change could not be saved. Try again.')) }
  }
  const markSeen = async () => {
    if (ro || !rec) return
    setNote('')
    try { const next = reviewed(rec); await saveScoreRecord(next); commit(recs.map((r) => (r.id === next.id ? next : r))) } catch { setNote(tr('The change could not be saved. Try again.')) }
  }
  const remove = async () => {
    if (ro || !rec) return
    setNote('')
    try {
      for (const p of mine) await deletePic(p.id)
      await deleteScoreRecord(rec.id)
      setPics((all) => (all || []).filter((p) => p.learnerId !== rec.learnerId)); commit(recs.filter((r) => r.id !== rec.id)); setAskDel(false); setSel('')
    } catch { setNote(tr('The sheet could not be deleted. Try again.')) }
  }

  useEffect(() => { // draw the saved picture, then the rings from the saved answers
    const c = cv.current
    if (!c || !pic || !rec) return
    let live = true
    loadImage(pic.img).then((img) => {
      if (!live || !cv.current) return
      c.width = img.width; c.height = img.height
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
      if (rings) drawRings(ctx, ringsOf(pic, rec, test), pic.px || SAVE_PX)
      drawScore(ctx, pic, rec)
    }).catch(() => {})
    return () => { live = false }
  }, [pic, rec, rings, test])

  const go = (d) => { const n = list[at + d]; if (n) setSel(n.learnerId) }
  const exportAll = async () => {
    setBusy(true); setNote('')
    try {
      const all = await checkedRows({ test, records: recs, learners, pics: pics || [], render: renderPicBytes })
      const bytes = checkedImagesZip(all)
      if (!bytes) { setNote(tr('No pictures were kept for these sheets yet, so there is nothing to put in the ZIP.')); setBusy(false); return }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' })); a.download = checkedZipName(test, cls, school.schoolYear)
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      const n = all.reduce((k, x) => k + x.pics.length, 0)
      setNote(fmt(n === 1 ? 'Saved 1 picture in the ZIP.' : 'Saved {n} pictures in the ZIP.', { n }))
    } catch { setNote(tr('The ZIP could not be made. Try again.')) }
    setBusy(false)
  }
  const kept = list.filter((r) => (pics || []).some((p) => p.learnerId === r.learnerId)).length

  return (
    <Modal title={tr('Checked answer sheets')} onClose={onClose} className="sheets-modal">
      <p className="sheets-sub">{testName(test)} · {fmt(list.length === 1 ? '{n} checked sheet' : '{n} checked sheets', { n: list.length })}{pics && list.length > kept ? ` · ${fmt('{n} without a picture', { n: list.length - kept })}` : ''}</p>
      {!list.length ? (
        <p className="muted">{tr('No checked sheets are saved for this test yet. Check the papers and press Save scores.')}</p>
      ) : (
        <div className="sheets-layout">
          <ul className="sheets-list" aria-label={tr('Checked answer sheets')}>
            {list.map((r) => {
              const l = people.get(r.learnerId), has = (pics || []).some((p) => p.learnerId === r.learnerId)
              return (
                <li key={r.id}>
                  <button type="button" className={`sheets-row ${rec?.id === r.id ? 'on' : ''}`} onClick={() => setSel(r.learnerId)}>
                    <span className="sheets-name">{learnerName(l)}</span>
                    {r.status === 'check' && <i className="sheets-dot warn" title={tr('Needs a look')} aria-label={tr('Needs a look')} />}
                    {pics && !has && <i className="sheets-dot dim" title={tr('No picture')} aria-label={tr('No picture')} />}
                    <span className="sheets-score">{r.score ?? '–'}<small>/{r.total}</small></span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="sheets-view">
            {rec && (
              <>
                <div className="sheets-head">
                  <div className="sheets-top">
                    <h4>{learnerName(people.get(rec.learnerId))}</h4>
                    <div className="sheets-nav">
                      <span className="sheets-count">{at + 1} / {list.length}</span>
                      <button type="button" className="btn secondary" disabled={at <= 0} onClick={() => go(-1)}>{tr('Previous')}</button>
                      <button type="button" className="btn secondary" disabled={at >= list.length - 1} onClick={() => go(1)}>{tr('Next')}</button>
                    </div>
                  </div>
                  <div className="sheets-stats">
                    <span className="sheets-pill big"><b>{rec.score ?? '–'}</b> / {rec.total}</span>
                    <span className="sheets-pill good">{fmt('{n} right', { n: t.right })}</span>
                    <span className="sheets-pill bad">{fmt('{n} wrong', { n: t.wrong })}</span>
                    <span className="sheets-pill">{fmt('{n} blank', { n: t.none })}</span>
                    {rec.set && <span className="sheets-pill">{fmt('Set {L}', { L: rec.set })}</span>}
                    {rec.pages?.[1]?.file && <span className="sheets-pill file" title={rec.pages[1].file}>{rec.pages[1].file.slice(0, 28)}</span>}
                    <span className="sheets-tools">
                      {rec.status === 'check' && <button type="button" className="btn secondary" disabled={ro} onClick={markSeen}>{tr('I checked it, it is fine')}</button>}
                      {!askDel ? <button type="button" className="sheets-del" disabled={ro} onClick={() => setAskDel(true)}>{tr('Delete this checked sheet')}</button>
                        : <span className="sheets-confirm">{tr('Delete the score and the picture of this sheet?')} <button type="button" className="btn" onClick={remove}>{tr('Yes, delete')}</button> <button type="button" className="btn secondary" onClick={() => setAskDel(false)}>{tr('Keep it')}</button></span>}
                    </span>
                  </div>
                </div>
                <div className="sheets-scroll">
                  <details className="check-answers sheets-answers" open>
                    <summary>{tr('Answers read')}</summary>
                    <div className="check-grid">
                      {rows.map((r) => <button type="button" key={r.n} onClick={() => setFixN(r.n)} className={`check-cell ${fixN === r.n ? 'sel' : ''} ${r.fixed ? 'fixed' : ''} ${r.state === 'void' ? 'void' : r.state === 'warn' ? 'warn' : r.state === 'good' ? 'good' : r.state === 'bad' ? 'bad' : ''}`} title={r.state === 'bad' && r.key ? fmt('Right answer: {a}', { a: r.key }) : undefined}><small className="ck-key" title={tr('Right answer')}>{r.state === 'void' ? '' : r.special === 'bonus' ? tr('bonus') : r.key || '–'}</small><span className="ck-read"><i>{r.n}</i>{r.state === 'void' ? tr('void') : r.a || '–'}</span></button>)}
                    </div>
                  </details>
                  {fixN > 0 && (() => {
                    const row = rows.find((q) => q.n === fixN)
                    return (
                      <div className="check-fix" role="group" aria-label={fmt('Fix item {n}', { n: fixN })}>
                        <b>{tr('Item')} {fixN}</b>
                        <span className="muted">{row?.fixed ? tr('You set this answer.') : row?.state === 'warn' ? tr('Two bubbles were read. Which one counts?') : tr('Tap the answer that counts.')}</span>
                        <span className="check-fix-tags">
                          {tagsOf(test, fixN, mine).map((g) => <button type="button" key={g} disabled={ro} className={`btn secondary ${row?.a === g && row?.state !== 'warn' ? 'on' : ''}`} onClick={() => fix(fixN, g)}>{g}</button>)}
                          <button type="button" className="btn secondary" disabled={ro} onClick={() => fix(fixN, '')}>{tr('No answer')}</button>
                          <button type="button" className="btn secondary" onClick={() => setFixN(0)}>{tr('Close')}</button>
                        </span>
                      </div>
                    )
                  })()}
                  {mine.length > 1 && <div className="check-key-sets" role="tablist">{mine.map((p) => <button type="button" key={p.id} role="tab" aria-selected={pic?.page === p.page} className={`btn secondary${pic?.page === p.page ? ' on' : ''}`} onClick={() => setPage(p.page)}>{tr('Page')} {p.page}</button>)}</div>}
                  {pics === null ? <div className="check-progress" role="status"><BusyMark label="" size={26} /><span>{tr('Loading the pictures…')}</span></div>
                    : pic ? (
                      <>
                        <label className="check sheets-rings"><input type="checkbox" checked={rings} onChange={(e) => setRings(e.target.checked)} /> {tr('Show the rings (green right, red wrong, orange two bubbles)')}</label>
                        <canvas ref={cv} className="sheets-canvas" aria-label={tr('The checked answer sheet')} />
                      </>
                    ) : <p className="print-warn">{tr('The picture of this sheet was not kept: it was saved before pictures were kept. The answers above are saved. Check the paper again and press Save scores to keep its picture.')}</p>}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {note && <p className="muted sheets-note" role="status">{note}</p>}
      <div className="modal-foot sheets-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Close')}</button>
        <button type="button" className="btn secondary" disabled={!kept || pics === null} title={pics && !kept ? tr('There are no pictures to print yet. Check the papers and press Save scores to keep their pictures.') : undefined} onClick={() => setPrintOpen(true)}>{tr('Print preview')}</button>
        <button type="button" className="btn" disabled={!kept || busy || pics === null} title={pics && !kept ? tr('No pictures were kept for these sheets yet, so there is nothing to put in the ZIP.') : undefined} onClick={exportAll}>{busy ? tr('Working…') : tr('Save as ZIP (pictures)')}</button>
      </div>
      {printOpen && pics && createPortal(<CheckedPrintDialog test={test} list={list} pics={pics} selId={rec?.learnerId || ''} onClose={() => setPrintOpen(false)} />, document.body)}
    </Modal>
  )
}
