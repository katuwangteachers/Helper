import { useState } from 'react'
import { useT } from './LangContext.jsx'
import TosDialog from './TosDialog.jsx'
import { competencyCoverage, totalItems } from '../lib/tests.js'
import { fileOf } from '../lib/fileNames.js'
import { makeTestPaperDocx, testPaperName } from '../lib/paper.js'
import { makeTosExport, makeTosTemplate, tosExportName, tosTemplateName } from '../lib/tos.js'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
function download(bytes, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes], { type: name.endsWith('.docx') ? DOCX : XLSX }))
  a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

// First question of the Test step: is there a Table of Specification? (optional, never blocks)
export default function TosCard({ test, info, onChange }) {
  const tr = useT()
  const [open, setOpen] = useState(false)
  const cov = competencyCoverage(test)
  const rows = (test.competencies || []).filter((c) => c.name || c.code)
  const exportTos = () => download(makeTosExport(test, info), info.stem ? fileOf(info.stem, 'TOS', 'xlsx') : tosExportName(test))
  const template = () => download(makeTosTemplate(), info.stem ? fileOf(info.stem, 'TOS template', 'xlsx') : tosTemplateName())
  const paperDoc = () => download(makeTestPaperDocx(test, info), info.stem ? fileOf(info.stem, 'Test paper', 'docx') : testPaperName(test))
  const use = (patch) => {
    const { key, ...rest } = patch
    setOpen(false); onChange({ ...rest, tos: 'yes' })
    if (key) onChange({ key }) // after the parts, so the key is not moved around with them
  }
  const total = totalItems(test)

  return (
    <div className="tos-box">
      <div className="key-head">
        <h3 className="parts-h">{tr('Table of Specification (TOS)')}</h3>
        {test.tos === 'yes' && rows.length > 0 && <span className="chip"><b>{cov.competencies}</b> {tr('competency / competencies').split(' / ')[cov.competencies === 1 ? 0 : 1]} &middot; <b>{cov.tagged}</b> {tr('of')} {total} {tr('items')}</span>}
      </div>

      {!test.tos && (
        <>
          <p className="muted">{tr('Do you have a TOS for this test? It lists each competency and the items that test it. This is optional.')}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => { onChange({ tos: 'yes' }); setOpen(true) }}>{tr('Yes, I have a TOS')}</button>
            <button type="button" className="btn secondary" onClick={() => onChange({ tos: 'no' })}>{tr('No, not now')}</button>
          </div>
        </>
      )}

      {test.tos === 'yes' && (
        <>
          <p className="muted">{tr(rows.length ? 'Your TOS is on this test. You can still edit the competencies below.' : 'Upload your TOS (Excel, Word or CSV) or a whole test paper (.docx), or paste the table, and the competencies below fill in by themselves.')}</p>
          <div className="actions">
            <button type="button" className={rows.length ? 'btn secondary' : 'btn'} onClick={() => setOpen(true)}>{tr(rows.length ? 'Replace TOS' : 'Upload TOS')}</button>
            {rows.length > 0 && <button type="button" className="btn secondary" onClick={exportTos}>{tr('Download TOS (Excel)')}</button>}
            <button type="button" className="btn secondary" onClick={template}>{tr('TOS template')}</button>
            <button type="button" className="btn secondary" onClick={paperDoc}>{tr('Test paper template (Word)')}</button>
            <button type="button" className="linklike" onClick={() => onChange({ tos: '' })}>{tr('Change my answer')}</button>
          </div>
        </>
      )}

      {test.tos === 'no' && (
        <>
          <p className="muted">{tr('No TOS. Scores, item analysis and MPS work without it. You can tag competencies by hand below, or add a TOS later.')}</p>
          <div className="actions">
            <button type="button" className="btn secondary" onClick={() => { onChange({ tos: 'yes' }); setOpen(true) }}>{tr('I have a TOS now')}</button>
            {rows.length > 0 && <button type="button" className="btn secondary" onClick={exportTos}>{tr('Download TOS (Excel)')}</button>}
          </div>
        </>
      )}

      {open && <TosDialog test={test} onUse={use} onTemplate={template} onClose={() => setOpen(false)} />}
    </div>
  )
}
