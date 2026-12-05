import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from './LangContext.jsx'
import CompetencyEditor from './CompetencyEditor.jsx'
import TosDialog from './TosDialog.jsx'
import Modal from './Modal.jsx'
import { getBank, saveBank } from '../lib/testStore.js'
import { builderCompetencies, competencyTest } from '../lib/trBuilder.js'
import { competencyCoverage } from '../lib/tests.js'
import { competencyRanking, hardCountOf } from '../lib/trCompetency.js'
import { makeTosTemplate, tosTemplateName } from '../lib/tos.js'
import './importDialog.css'
import '../pages/testBuilder.css'

// builder S5: the list of competencies and their item placement, then the same table as Competencies analysis of a Test Result.
export default function BuilderCompetencies({ competencies, sheet, disabled, onChange, analysisHost = null }) {
  const tr = useT()
  const [bank, setBank] = useState([])
  useEffect(() => { getBank().then((b) => setBank(b || [])).catch(() => {}) }, [])
  const changeBank = (next) => { setBank(next); saveBank(next).catch(() => {}) }
  const cp = builderCompetencies(sheet, competencies)
  const ranking = cp.ready && cp.rows.length >= 2 ? competencyRanking(cp.rows) : []

  // builder S5b: a TOS or competency list (Excel, Word, PDF, CSV) dropped here, or chosen, opens the same reader as the Test page.
  const [file, setFile] = useState(null)
  const [over, setOver] = useState(false)
  const [editing, setEditing] = useState(false)
  const fileRef = useRef(null)
  const take = (f) => { if (f && !disabled) setFile(f) }
  const template = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([makeTosTemplate()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    a.download = tosTemplateName()
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }
  const use = (patch) => { setFile(null); if (patch.competencies) onChange(patch.competencies) }
  const test = competencyTest(sheet.hp, competencies)
  const cov = competencyCoverage(test)
  const named = (competencies || []).filter((c) => c.name || c.code).length
  const dropProps = {
    onDragOver: (e) => { e.preventDefault(); if (!disabled) setOver(true) }, onDragLeave: () => setOver(false),
    onDrop: (e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]) },
  }
  const picker = <input ref={fileRef} type="file" hidden accept=".xls,.xlsx,.xlsm,.docx,.doc,.pdf,application/pdf,.csv,.tsv,.txt,text/csv,text/plain"
                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; take(f) }} />
  // the analysis table can be drawn somewhere else on the page (analysisHost); the bar and its pop-ups stay where the component is placed
  const analysis = (
    <section className="bd-comps bd-an">
        <h4 className="rs-h">{tr('Competency performance analysis')}</h4>
        {cp.rows.length > 0 && cp.ready ? (
          <>
            {ranking.length > 0 && (
              <div className="bd-rank">
                <h5>{tr('Competency ranking')}</h5>
                <p className="muted">{tr(hardCountOf(ranking.length) ? 'From the hardest to the easiest. The 3 hardest are flagged.' : 'From the hardest to the easiest.')}</p>
                <ol>{ranking.map((r) => (
                  <li key={r.key} className={r.hard ? 'hard' : ''}>
                    <b className="bd-rank-n">{r.rank}</b>
                    <span className="bd-rank-name">{r.code ? <small>{r.code}</small> : null}{r.name}{r.hard && <span className="bd-rank-flag">{tr('Hardest')}</span>}</span>
                    <span className="bd-rank-bar" aria-hidden="true"><i className={r.tone} style={{ width: `${Math.max(2, Math.min(100, r.meanPct))}%` }} /></span>
                    <span className={`rs-int ${r.tone === 'good' ? 'good' : r.tone === 'mid' ? 'warn' : 'bad'}`}>{r.meanPct}%</span>
                  </li>
                ))}</ol>
              </div>
            )}
            <div className="table-wrap rs-comp">
              <table className="table rs-t">
                <thead><tr><th>{tr('Learning competencies')}</th><th>{tr('Item placement')}</th><th>{tr('Total test items')}</th><th>{tr('Total score')}</th><th>{tr('Mean')}</th><th>{tr('Mean percentage score')}</th><th>{tr('Variance')}</th><th>{tr('Standard deviation')}</th></tr></thead>
                <tbody>{cp.rows.map((r) => (
                  <tr key={r.key}>
                    <td className="rs-name">{r.code ? <small>{r.code}</small> : null}{r.name}</td>
                    <td className="rs-n">{r.placement}</td><td className="rs-n">{r.totalItems}</td><td className="rs-n">{r.totalScore}</td><td className="rs-n">{r.mean}</td>
                    <td className="rs-n"><span className={`rs-int ${r.tone === 'good' ? 'good' : r.tone === 'mid' ? 'warn' : 'bad'}`}>{r.meanPct}%</span></td>
                    <td className="rs-n">{r.variance}</td><td className="rs-n">{r.sd}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <p className="rs-conclusion">{cp.conclusion}</p>
          </>
        ) : <p className="muted">{tr('Add competencies with their item numbers, and fill Freq. and Correct, to see this table.')}</p>}
    </section>
  )
  return (
    <section className="bd-comps">
      {/* builder S5c: the page only shows a summary; the competencies are edited in a pop-up */}
      <div className={`bd-comp-bar ${over ? 'over' : ''}`} {...dropProps}>
        <h3 className="parts-h">{tr('Competencies')} <span className="muted">({tr('optional, you can add them later')})</span></h3>
        <span className="chip"><b>{named}</b> {tr('competency / competencies').split(' / ')[named === 1 ? 0 : 1]} &middot; <b>{cov.tagged}</b> {tr('of')} {sheet.hp} {tr('items tagged')}</span>
        <span className="bd-comp-btns">
          {picker}
          <button type="button" className="btn secondary" disabled={disabled} onClick={() => fileRef.current?.click()}>{tr('Upload TOS')}</button>
          <button type="button" className="btn" onClick={() => setEditing(true)}>{tr(disabled ? 'View competencies' : 'Edit competencies')}</button>
        </span>
      </div>
      {editing && (
        <Modal title={tr('Competencies')} onClose={() => setEditing(false)} wide className="xwide">
          <div className={`drop compact bd-drop ${over ? 'over' : ''}`} {...dropProps}>
            <p className="drop-main">{tr('Drop your TOS or competency list here, or')} <button type="button" className="linklike" disabled={disabled} onClick={() => fileRef.current?.click()}>{tr('choose a file')}</button>.</p>
            <p className="muted drop-hint">{tr('Excel, Word (.docx), PDF with text, or CSV, with the competency and its item numbers. You check it before it is used.')}</p>
          </div>
          <fieldset disabled={disabled}>
            <CompetencyEditor wrap test={test} bank={bank} onChange={(patch) => onChange(patch.competencies)} onBank={changeBank} />
          </fieldset>
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setEditing(false)}>{tr('Done')}</button></div>
        </Modal>
      )}
      {analysisHost ? createPortal(analysis, analysisHost) : analysis}
      {file && <TosDialog builder test={competencyTest(sheet.hp, competencies)} initialFile={file} onUse={use} onTemplate={template} onClose={() => setFile(null)} />}
    </section>
  )
}
