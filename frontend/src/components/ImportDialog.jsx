import { useMemo, useRef, useState } from 'react'
import IconBtn from './IconBtn.jsx'
import Modal from './Modal.jsx'
import { useLang } from './LangContext.jsx'
import { translateNote } from '../lib/lang.js'
import { parseRoster, planImport, learnerName, classLabel } from '../lib/classes.js'
import './importDialog.css'
import {
  readRosterFile, findClassFor, niceClassFromInfo, makeExcelTemplate, makeMasterListDocx, makeSf1Template,
  excelTemplateName, masterListTemplateName, sf1TemplateName,
} from '../lib/rosterFiles.js'

const KIND_TEXT = { sf1: 'School Form 1 (SF1)', docx: 'Class Master List (Word)', excel: 'Excel list', text: 'Text list' }
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

function save(bytes, name, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// Import learners from: an SF1 (Elementary, Junior High or Senior High, .xls or .xlsx), a Class Master List (.docx),
// an Excel list, a CSV/text file, or pasted text. If the file names a class that is not the open one,
// the learners can go to the matching class, or to a new class made from the file.
export default function ImportDialog({ classes, current, learners, schoolYear, school, onImport, onClose }) {
  const { t, lang } = useLang()
  const [text, setText] = useState('')
  const [file, setFile] = useState(null) // { name, kind, rows, info }
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const [target, setTarget] = useState(current?.id || '')
  const fileRef = useRef(null)

  const pasted = useMemo(() => parseRoster(text).rows, [text])
  const rows = file ? file.rows : pasted
  const info = file?.info
  const matched = useMemo(() => (info ? findClassFor(info, classes) : null), [info, classes])
  const canMakeNew = !!(info && info.grade && info.section && !matched)

  const options = useMemo(() => {
    const o = []
    if (matched) o.push({ key: matched.id, label: `${t(classLabel(matched))} ${t('(the class in this file)')}` })
    if (canMakeNew) o.push({ key: 'new', label: `${t('New class:')} ${t(classLabel(niceClassFromInfo(info)))}` })
    if (current && current.id !== matched?.id) o.push({ key: current.id, label: `${t(classLabel(current))} ${t('(the open class)')}` })
    return o
  }, [matched, canMakeNew, current, info, lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const targetId = options.some((o) => o.key === target) ? target : options[0]?.key || ''
  const existing = useMemo(() => (targetId && targetId !== 'new' ? learners.filter((l) => l.classId === targetId) : []), [learners, targetId])
  const plan = useMemo(() => planImport(rows, existing), [rows, existing])
  const warnings = plan.add.filter((r) => r.warning).length
  const noTarget = !targetId
  const yearDiffers = info?.schoolYear && schoolYear && info.schoolYear.replace(/\s/g, '') !== schoolYear.replace(/\s/g, '')

  const load = async (f) => {
    if (!f) return
    setErr(''); setFile(null)
    if (f.size > 8 * 1024 * 1024) return setErr(t('That file is too big.'))
    try {
      const r = await readRosterFile(await f.arrayBuffer(), f.name)
      if (!r.rows.length) return setErr(t('No learners were found in that file.'))
      setFile({ ...r, name: f.name }); setText('')
      const m = r.info && findClassFor(r.info, classes)
      setTarget(m ? m.id : r.info?.grade && r.info?.section ? 'new' : current?.id || '')
    } catch (e) { setErr(t(e.message || 'Could not read that file.')) }
  }
  const pick = (e) => { const f = e.target.files?.[0]; e.target.value = ''; load(f) }
  const drop = (e) => { e.preventDefault(); setOver(false); load(e.dataTransfer.files?.[0]) }

  const go = async () => {
    setBusy(true)
    try {
      await onImport(plan.add, targetId === 'new' ? { newClass: niceClassFromInfo(info) } : { classId: targetId })
    } finally { setBusy(false) }
  }
  const forClass = learners.filter((l) => l.classId === current?.id)
  const tpl = {
    grade: current?.grade || '', section: current?.section || '', adviser: current?.adviser || '', schoolYear, learners: forClass,
  }
  const sf1 = { ...tpl, schoolId: school?.schoolId || '', schoolName: school?.schoolName || '' }

  return (
    <Modal title={t('Import learners')} onClose={onClose} wide>
      <div
        className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}
      >
        <input ref={fileRef} type="file" hidden onChange={pick}
               accept=".xls,.xlsx,.xlsm,.docx,.csv,.tsv,.txt,text/csv,text/plain" />
        <p style={{ margin: '0 0 8px' }}>
          {t('Drop a file here, or')} <button type="button" className="linklike" onClick={() => fileRef.current?.click()}>{t('choose a file')}</button>.
        </p>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {t('SF1 from LIS (Elementary, Junior High or Senior High, .xls or .xlsx) · Class Master List (.docx) · Excel or CSV list')}
        </p>
      </div>
      {err && <p className="error" role="alert">{err}</p>}

      {file ? (
        <p className="import-file" role="status">
          <strong>{file.name}</strong> &middot; {t(KIND_TEXT[file.kind])}
          {info?.grade && info?.section && <> &middot; {t(classLabel(niceClassFromInfo(info)))}</>}
          {info?.schoolYear && <> &middot; SY {info.schoolYear}</>}
          {info?.track && <> &middot; {info.track}</>}
          {info?.semester && <> &middot; {info.semester} {t('semester')}</>}
          {' '}<IconBtn sm icon="trash" variant="danger" label={t('Remove')} onClick={() => { setFile(null); setErr('') }} />
        </p>
      ) : (
        <details className="paste-box" open={!!text}>
          <summary>{t('Or paste a list')}</summary>
          <textarea className="paste" rows={5} value={text} onChange={(e) => setText(e.target.value)}
                    placeholder={'Cruz, Juan\nReyes, Maria\n...'} aria-label={t('Learner list')} />
        </details>
      )}

      {file && options.length > 0 && (
        <label className="field" style={{ marginTop: 10 }}>
          <span className="field-label">{t('Add to')}</span>
          <select value={targetId} onChange={(e) => setTarget(e.target.value)}>
            {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
      )}
      {yearDiffers && <p className="warn-line">{lang === 'fil' ? `Para sa taong panuruan ${info.schoolYear} ang listahang ito, pero ${schoolYear} ang gamit ng app.` : `This list is for school year ${info.schoolYear}, but the app is on ${schoolYear}.`}</p>}
      {!file && !current && rows.length > 0 && <p className="warn-line">{t('Open or add a class first, or import a file that names its class.')}</p>}

      {rows.length > 0 && (
        <>
          <p className="import-sum" role="status">
            <strong>{plan.add.length}</strong> {t('ready to add')}
            {plan.skipped.length > 0 && <>, <strong>{plan.skipped.length}</strong> {t('already there')}</>}
            {warnings > 0 && <>, <strong>{warnings}</strong> {t('to look at')}</>}
          </p>
          <div className="table-wrap short">
            <table className="table">
              <thead><tr><th>{t('Name')}</th><th>LRN</th><th>{t('Sex')}</th><th>{t('Ethnicity')}</th><th>{t('Note')}</th></tr></thead>
              <tbody>
                {plan.add.map((r, i) => (
                  <tr key={`a${i}`}><td>{learnerName(r)}</td><td>{r.lrn}</td><td>{r.sex}</td><td>{r.ethnicity}</td><td className={r.warning ? 'warn' : ''}>{translateNote(lang, r.warning)}</td></tr>
                ))}
                {plan.skipped.map((s, i) => (
                  <tr key={`s${i}`} className="skipped"><td>{learnerName(s.row)}</td><td>{s.row.lrn}</td><td>{s.row.sex}</td><td>{s.row.ethnicity}</td><td>{t('Skipped:')} {t(s.reason)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>
            {t('Names and LRNs are kept as written in the file. Use Edit on a learner to fix a note afterwards.')}
          </p>
        </>
      )}

      <div className="actions" style={{ marginTop: 12 }}>
        <button type="button" className="ghost" onClick={() => save(makeSf1Template(sf1), sf1TemplateName(current && classLabel(current)), XLSX_TYPE)}>{t('SF1 template')}</button>
        <button type="button" className="ghost" onClick={() => save(makeExcelTemplate(forClass), excelTemplateName(current && classLabel(current)), XLSX_TYPE)}>{t('Excel template')}</button>
        <button type="button" className="ghost" onClick={() => save(makeMasterListDocx(tpl), masterListTemplateName(current && classLabel(current)), DOCX_TYPE)}>{t('Word template')}</button>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="btn" disabled={!plan.add.length || busy || noTarget} onClick={go}>
          {plan.add.length ? (lang === 'fil' ? `Idagdag ang ${plan.add.length} mag-aaral` : `Add ${plan.add.length} learner${plan.add.length === 1 ? '' : 's'}`) : t('Add learners')}
        </button>
      </div>
    </Modal>
  )
}
