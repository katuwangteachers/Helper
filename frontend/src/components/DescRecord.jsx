import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { useLock } from './ReadOnly.jsx'
import EcrPrint from './EcrPrint.jsx'
import PrintPreview from './PrintPreview.jsx'
import { learnerName, classLabel } from '../lib/classes.js'
import { paperOf } from '../lib/sheet.js'
import { bandRows, summaryRows, printMeta } from '../lib/ecrSheet.js'
import { ecrWorkbook } from '../lib/ecrXlsx.js'
import { recordStem, fileOf } from '../lib/fileNames.js'
import { ECR_TERMS } from '../lib/ecr.js'
import * as D from '../lib/ecrDesc.js'
import { getDesc, saveDesc } from '../lib/ecrStore.js'
import Skeleton from './Skeleton.jsx'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const TABS = [...ECR_TERMS, 'final']
const tabName = (t) => (t === 'final' ? 'Final rating' : `Term ${t}`)

// The class record of Kindergarten and Grade 1 (s31b): a level per competency and a rating per term, no numbers.
export default function DescRecord({ school, cls, subject, learners, year, paperId }) {
  const tr = useT()
  const { on: ro, lock } = useLock()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [rec, setRec] = useState(null)
  const [tab, setTab] = useState('1')
  const [dialog, setDialog] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [preview, setPreview] = useState(false)
  const ref = useRef(null) // the newest copy, so quick tapping never saves an old one
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    let live = true
    setRec(null); ref.current = null; setError(''); setNote(''); setDialog(null)
    getDesc(cls.id, subject).then((saved) => {
      if (!live) return
      const r = D.cleanDesc(saved, { classId: cls.id, subject })
      ref.current = r; setRec(r)
    }).catch(() => live && setError('Could not read the saved class record.'))
    return () => { live = false }
  }, [cls.id, subject])

  const change = (fn) => {
    if (ro) return // an archived year is never saved to
    const next = fn(ref.current)
    ref.current = next; setRec(next)
    queue.current = queue.current.then(() => saveDesc(next)).then(() => setNote('Saved on this device'))
      .catch(() => { setNote(''); setError('Could not save. Check that Katuwang is still running, then tap again.') })
  }

  const isTerm = tab !== 'final'
  const runs = rec && (!isTerm || rec.termsUsed.includes(tab))
  const table = useMemo(() => {
    if (!rec) return null
    const args = { rec, learners, name: learnerName }
    return isTerm ? D.descTermTable({ ...args, term: tab }) : D.descFinalTable(args)
  }, [rec, tab, learners]) // eslint-disable-line react-hooks/exhaustive-deps
  const canExport = !!rec && learners.length > 0
  const paper = paperOf(paperId)
  const info = () => [`${classLabel(cls)} · ${subject} · S.Y. ${year}`, `Teacher: ${school.teacherName || '________'}`, D.legend()]
  const sheetTitle = (t) => `CLASS RECORD: ${t === 'final' ? 'FINAL RATINGS' : `TERM ${t}`}`

  const download = () => {
    const wanted = TABS.filter((t) => t === 'final' || rec.termsUsed.includes(t))
    const sheets = wanted.map((t) => ({
      name: tabName(t), title: sheetTitle(t), lines: [school.schoolName || '', ...info()],
      table: t === 'final' ? D.descFinalTable({ rec, learners, name: learnerName }) : D.descTermTable({ rec, term: t, learners, name: learnerName }),
      sign: ['I certify that this is a true and correct report.', '', `${school.teacherName || '______________________'} (Teacher)`, '', 'Attested by:', '', `${school.schoolHead || '______________________'} (School head)`],
    }))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([ecrWorkbook(sheets)], { type: XLSX_TYPE }))
    a.download = fileOf(recordStem(cls, subject, 'All terms', year), '', 'xlsx')
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  if (!rec) return error ? <p className="muted">{tr(error)}</p> : <Skeleton label={tr('Loading...')} />
  const comps = rec.terms[tab]?.comps || []
  const ids = learners.map((l) => l.id)

  // Arrow keys move between boxes; B, D, C set a level; Delete clears it.
  const keyDown = (e, learnerId, compId) => {
    const el = e.currentTarget
    const r = Number(el.dataset.r), c = Number(el.dataset.c)
    const go = (dr, dc) => { const n = el.closest('table').querySelector(`button[data-r="${r + dr}"][data-c="${c + dc}"]`); if (n) { e.preventDefault(); n.focus() } }
    const k = e.key
    if (k === 'ArrowDown') go(1, 0); else if (k === 'ArrowUp') go(-1, 0); else if (k === 'ArrowRight') go(0, 1); else if (k === 'ArrowLeft') go(0, -1)
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); change((x) => D.setMark(x, tab, learnerId, compId, '')) }
    else if (k.length === 1 && D.SCALE.some((l) => l.code === k.toUpperCase())) { e.preventDefault(); change((x) => D.setMark(x, tab, learnerId, compId, k.toUpperCase())) }
  }

  let row = -1
  const dialogComp = dialog?.type === 'comp' ? comps.find((c) => c.id === dialog.id) : null

  return (
    <>
      <div className="dsc-bar">
        <div className="chips">
          {D.SCALE.map((l) => <span className={`chip dsc-chip ${l.code}`} key={l.code}><b>{l.code}</b> {l.label}</span>)}
        </div>
        <fieldset className="dsc-terms"><legend className="field-label">{tr('Terms this subject runs')}</legend>
          {ECR_TERMS.map((t) => (
            <label key={t} className="check"><input type="checkbox" checked={rec.termsUsed.includes(t)}
              onChange={(e) => change((r) => D.setTermsUsed(r, e.target.checked ? [...r.termsUsed, t] : r.termsUsed.filter((x) => x !== t)))} /> {tr(`Term ${t}`)}</label>
          ))}
        </fieldset>
        {note && <span className="chip">{tr(note)}</span>}
        <div className="rec-actions">
          <button type="button" className="btn secondary" disabled={!canExport} onClick={download}>{tr('Download')}</button>
          <button type="button" className="btn secondary" disabled={!canExport || !runs} onClick={() => setPreview(true)}>{tr('Preview')}</button>
        </div>
      </div>

      {!learners.length ? <p className="muted">{tr('This class has no learners yet.')}</p> : (
        <>
          <div className="rec-tabs">
            <div className="seg" role="group" aria-label={tr('Sheet')}>
              {TABS.map((t) => <button type="button" key={t} className={tab === t ? 'on' : ''} aria-pressed={tab === t} onClick={() => { setTab(t); setError('') }}>{tr(tabName(t))}</button>)}
            </div>
            {isTerm && runs && <button type="button" className="btn secondary" {...lock()} onClick={() => setDialog({ type: 'add' })}>{tr('Add competencies')}</button>}
          </div>
          {error && <p className="error" role="alert">{tr(error)}</p>}
          {!runs ? <p className="muted">{fmt('This subject does not run in Term {n}. Tick the term above to use it.', { n: tab })}</p>
            : isTerm && !comps.length ? (
              <div className="dsc-empty"><p><strong>{fmt('No competencies in Term {n} yet.', { n: tab })}</strong> {tr('Type or paste them, one on each line, then tap a box to give each learner a level.')}</p>
                <button type="button" className="btn" {...lock()} onClick={() => setDialog({ type: 'add' })}>{tr('Add competencies')}</button></div>
            ) : (
              <div className="table-wrap ecr-wrap">
                <table className="table ecr-table dsc-table">
                  <thead>
                    {isTerm ? (
                      <tr><th className="ecr-name">{tr("Learner's name")}</th>
                        {comps.map((c) => <th key={c.id} className="dsc-comp"><button type="button" className="dsc-head" {...lock({ title: tr('Rename, remove or mark everyone') })} onClick={() => setDialog({ type: 'comp', id: c.id })}>{c.name}</button></th>)}
                        <th>{tr('Rating')}</th></tr>
                    ) : <tr>{table.head[0].slice(1).map((h, i) => <th key={i} className={i === 0 ? 'ecr-name' : ''}>{h.t}</th>)}</tr>}
                  </thead>
                  <tbody>
                    {bandRows(table.rows, (r) => r, 0).map((b, i) => {
                      if (b.band) return <tr key={`b${i}`} className="ecr-band"><td className="ecr-name">{b.band}</td><td colSpan={isTerm ? comps.length + 1 : table.head[0].length - 2} /></tr>
                      const r = b.cells
                      if (!isTerm) return <tr key={r.learner.id}><td className="ecr-name">{learnerName(r.learner)}</td>{r.terms.map((l, k) => (rec.termsUsed.includes(ECR_TERMS[k]) ? <td key={k}>{l ? l.code : ''}</td> : null))}<td className="ecr-grade">{r.level ? r.level.code : ''}</td><td>{r.level ? r.level.label : ''}</td></tr>
                      row++
                      return (
                        <tr key={r.learner.id}>
                          <td className="ecr-name">{learnerName(r.learner)}</td>
                          {comps.map((c, ci) => {
                            const code = rec.terms[tab].marks[r.learner.id]?.[c.id] || ''
                            return (
                              <td key={c.id} className="ecr-cell">
                                <button type="button" className={`dsc-mark ${code || 'none'}`} data-r={row} data-c={ci} {...lock()}
                                  aria-label={`${learnerName(r.learner)}, ${c.name}: ${code ? D.SCALE.find((l) => l.code === code).label : tr('no level')}`}
                                  onClick={() => change((x) => D.setMark(x, tab, r.learner.id, c.id, D.nextMark(code)))}
                                  onKeyDown={(e) => keyDown(e, r.learner.id, c.id)}>{code || '+'}</button>
                              </td>
                            )
                          })}
                          <td className="ecr-calc ecr-grade" title={r.level ? r.level.label : fmt('{a} of {b} marked', { a: r.done, b: r.total })}>{r.level ? r.level.code : <span className="muted">{r.done}/{r.total}</span>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          {runs && (!isTerm || comps.length > 0) && (
            <>
              <div className="table-wrap rec-sum">
                <table className="table">
                  <thead><tr>{summaryRows(table.summary)[0].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>{summaryRows(table.summary).slice(1).map((r) => <tr key={r[0]}>{r.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <p className="muted">{tr('Tap a box to go Beginning, Developing, Consistent, then empty. On a keyboard press B, D or C, Delete to clear, arrows to move. Tap a competency name to rename it, remove it or mark everyone. The rating of a term shows when a learner has a level in every competency: it is the average of the levels, rounded up from the half. The final rating is the average of the term ratings.')}</p>
            </>
          )}
        </>
      )}

      {dialog?.type === 'add' && <AddDialog term={tab} onClose={() => setDialog(null)} onAdd={(text) => { const out = D.addCompetencies(ref.current, tab, text); change(() => out.rec); return out }} />}
      {dialogComp && (
        <CompDialog comp={dialogComp} marked={D.marksIn(rec, tab, dialogComp.id)} onClose={() => setDialog(null)}
          onRename={(name) => { const out = D.renameCompetency(ref.current, tab, dialogComp.id, name); if (out.error) return out.error; change(() => out.rec); return '' }}
          onAll={(code) => change((x) => D.setAllMarks(x, tab, ids, dialogComp.id, code))}
          onRemove={() => { change((x) => D.removeCompetency(x, tab, dialogComp.id)); setDialog(null) }} />
      )}
      {preview && canExport && runs && (
        <PrintPreview title={tr('Print preview')} paper={paper} onClose={() => setPreview(false)}>
          <EcrPrint school={school} table={table} meta={printMeta({ grade: cls.grade, classText: classLabel(cls), subject, year, teacher: school.teacherName, tab, finalLabel: 'FINAL RATINGS' })} />
        </PrintPreview>
      )}
    </>
  )
}

function AddDialog({ term, onAdd, onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  const go = (e) => {
    e.preventDefault()
    if (!text.trim()) { setMsg(tr('Type at least one competency.')); return }
    const out = onAdd(text)
    if (!out.added) { setMsg(tr('Nothing was added: those are already in this term, or the term is full (30).')); return }
    if (out.skipped) { setMsg(fmt('{a} added, {b} skipped (already there, or the term is full).', { a: out.added, b: out.skipped })); setText(''); return }
    onClose()
  }
  return (
    <Modal title={`${tr('Add competencies')}: ${tr(`Term ${term}`)}`} onClose={onClose}>
      <form onSubmit={go}>
        <label className="field"><span className="field-label">{tr('One competency on each line (you can paste a list)')}</span>
          <textarea rows={8} value={text} autoFocus onChange={(e) => { setText(e.target.value); setMsg('') }} placeholder={tr('Names the colors\nCounts objects up to 10\nListens to a short story')} />
        </label>
        {msg && <p className="error" role="alert">{msg}</p>}
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>{tr('Close')}</button>
          <button type="submit" className="btn">{tr('Add')}</button>
        </div>
      </form>
    </Modal>
  )
}

function CompDialog({ comp, marked, onRename, onAll, onRemove, onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [name, setName] = useState(comp.name)
  const [err, setErr] = useState('')
  const save = (e) => {
    e.preventDefault()
    if (name.trim() === comp.name) { onClose(); return }
    const m = onRename(name)
    if (m) setErr(tr(m)); else onClose()
  }
  return (
    <Modal title={tr('Competency')} onClose={onClose}>
      <form onSubmit={save}>
        <label className="field"><span className="field-label">{tr('Competency')}</span>
          <input value={name} onChange={(e) => { setName(e.target.value); setErr('') }} autoComplete="off" autoFocus />
        </label>
        <div className="field"><span className="field-label">{tr('Mark everyone')}</span>
          <div className="dsc-all">
            {D.SCALE.map((l) => <button type="button" key={l.code} className={`btn secondary dsc-chip ${l.code}`} onClick={() => { if (marked && !window.confirm(tr('Some learners already have a level here. Replace every level?'))) return; onAll(l.code); onClose() }}>{l.label}</button>)}
            <button type="button" className="ghost" onClick={() => { if (marked && !window.confirm(tr('Clear every level of this competency?'))) return; onAll(''); onClose() }}>{tr('Clear all')}</button>
          </div>
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="modal-foot">
          <button type="button" className="ghost danger" onClick={() => { if (marked && !window.confirm(fmt('Remove this competency? {n} level(s) typed under it are removed.', { n: marked }))) return; onRemove() }}>{tr('Remove')}</button>
          <button type="submit" className="btn">{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}
