import { useMemo, useRef, useState } from 'react'
import IconBtn from './IconBtn.jsx'
import Modal from './Modal.jsx'
import { useLang } from './LangContext.jsx'
import { GRADES, classError, planImport } from '../lib/classes.js'
import { readRosterFile, niceClassFromInfo } from '../lib/rosterFiles.js'
import './importDialog.css'

const ACCEPT = '.xls,.xlsx,.xlsm,.docx,.csv,.tsv,.txt,text/csv,text/plain'
let seq = 0

// Add or edit a class (section).
// Adding: a file (SF1, Class Master List, Excel/CSV) can be dropped to fill in the class and bring its learners along.
// Dropping or choosing SEVERAL files makes one class from each file (a list where every class can be checked and fixed).
// onSave(class, rows) saves one class; onSaveMany([{ cls, rows }]) saves several.
export default function ClassDialog({ initial, others, onSave, onSaveMany, onClose }) {
  const { t, lang } = useLang()
  const [c, setC] = useState(initial)
  const [err, setErr] = useState('')
  const [file, setFile] = useState(null) // one file: { name, rows, info }
  const [batch, setBatch] = useState(null) // several files: [{ id, name, rows, info, grade, section, adviser, error }]
  const [fileErr, setFileErr] = useState('')
  const [over, setOver] = useState(false)
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)
  const isNew = !initial.id
  const set = (k) => (e) => { setC({ ...c, [k]: e.target.value }); setErr('') }

  // ---- reading files ----
  const readOne = async (f) => {
    const e = { id: `f${++seq}`, name: f.name, rows: [], info: null, grade: '', section: '', adviser: '', error: '' }
    if (f.size > 8 * 1024 * 1024) return { ...e, error: 'That file is too big.' }
    try {
      const r = await readRosterFile(await f.arrayBuffer(), f.name)
      if (!r.rows.length) return { ...e, error: 'No learners were found in that file.' }
      const n = r.info?.grade && r.info?.section ? niceClassFromInfo(r.info) : null
      return { ...e, rows: r.rows, info: r.info, grade: n?.grade || '', section: n?.section || '', adviser: n?.adviser || '' }
    } catch (x) { return { ...e, error: x.message || 'Could not read that file.' } }
  }
  const loadFiles = async (list) => {
    const fs = Array.from(list || [])
    if (!fs.length) return
    setFileErr(''); setErr(''); setReading(true)
    const read = []
    for (const f of fs) read.push(await readOne(f)) // one after the other: big files stay light on memory
    setReading(false)
    if (!batch && fs.length === 1) { // one file: fills the form, as before
      const r = read[0]
      if (r.error) { setFile(null); return setFileErr(t(r.error)) }
      setFile({ name: r.name, rows: r.rows, info: r.info })
      // Fill only what the file knows; never wipe what was typed.
      setC((x) => ({ ...x, grade: r.grade || x.grade, section: r.section || x.section, adviser: r.adviser || x.adviser }))
      return
    }
    const first = !batch && file ? [{ id: `f${++seq}`, name: file.name, rows: file.rows, info: file.info, grade: c.grade, section: c.section, adviser: c.adviser, error: '' }] : []
    setFile(null)
    setBatch([...(batch || first), ...read])
  }
  const pick = (e) => { const fs = e.target.files; const list = Array.from(fs || []); e.target.value = ''; loadFiles(list) }
  const drop = (e) => { e.preventDefault(); setOver(false); loadFiles(Array.from(e.dataTransfer.files || [])) }

  // ---- the several-files list ----
  const edit = (id, k, v) => { setBatch((all) => all.map((x) => (x.id === id ? { ...x, [k]: v } : x))); setErr('') }
  const drop1 = (id) => {
    const next = batch.filter((x) => x.id !== id)
    if (next.length === 1 && !next[0].error) { // back to one file: it fills the form again
      const r = next[0]
      setFile({ name: r.name, rows: r.rows, info: r.info })
      setC((x) => ({ ...x, grade: r.grade, section: r.section, adviser: r.adviser }))
      setBatch(null)
    } else setBatch(next.length ? next : null)
  }
  // a problem with each file's class: unreadable files are only skipped, the others must be fixed or removed
  const problems = useMemo(() => (batch || []).map((e, i) => {
    if (e.error) return ''
    return classError({ id: '', grade: e.grade, section: e.section }, [...others, ...batch.slice(0, i).filter((x) => !x.error)])
  }), [batch, others])
  const good = (batch || []).filter((e) => !e.error)
  const learnersIn = (rows) => planImport(rows, []).add

  const submit = async (e) => {
    e.preventDefault()
    if (batch) {
      if (!good.length) return setErr('There is no readable file here. Remove the files that could not be read, or choose others.')
      if (problems.some(Boolean)) return setErr('Choose a grade level and a new section name for each file marked in red, or remove it.')
      setBusy(true)
      const r = await onSaveMany(good.map((x) => ({ key: x.id, cls: { ...initial, grade: x.grade, section: x.section, adviser: x.adviser }, rows: learnersIn(x.rows) })))
      setBusy(false)
      if (r?.error) { // keep only what did not get saved, and say why
        setBatch((all) => (all || []).filter((x) => !(r.done || []).includes(x.id)))
        return setErr(r.error)
      }
      return
    }
    const m = classError(c, others)
    if (m) return setErr(m)
    setBusy(true)
    const r = await onSave(c, file ? learnersIn(file.rows) : [])
    setBusy(false)
    if (r?.error) setErr(r.error)
  }

  const info = file?.info
  const yearDiffers = (i) => i?.schoolYear && c.schoolYear && i.schoolYear.replace(/\s/g, '') !== String(c.schoolYear).replace(/\s/g, '')
  const total = good.reduce((n, x) => n + learnersIn(x.rows).length, 0)
  const fil = lang === 'fil'

  return (
    <Modal title={initial.id ? t('Edit class') : t('Add class')} onClose={onClose} wide={!!batch}>
      <form onSubmit={submit}>
        {!batch && (
          <>
            <div className="grid2">
              <label className="field"><span className="field-label">{t('Grade level')} <b>*</b></span>
                <select value={c.grade} onChange={set('grade')} autoFocus>
                  <option value="">{t('Choose...')}</option>
                  {GRADES.map((g) => <option key={g.value} value={g.value}>{t(g.label)}</option>)}
                </select>
              </label>
              <label className="field"><span className="field-label">{t('Section')} <b>*</b></span>
                <input value={c.section} onChange={set('section')} placeholder={t('Example: Rizal')} autoComplete="off" />
              </label>
            </div>
            <label className="field" style={{ marginTop: 14 }}><span className="field-label">{t('Adviser (optional)')}</span>
              <input value={c.adviser} onChange={set('adviser')} autoComplete="off" />
            </label>
          </>
        )}
        {isNew && (
          <div className={`drop ${batch ? 'compact' : 'gap'} ${over ? 'over' : ''}`}
               onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
            <input ref={fileRef} type="file" hidden multiple onChange={pick} accept={ACCEPT} />
            <p className="drop-main">
              {batch ? t('Drop more files here, or') : t('Or drop one or more files here to fill this in, or')} <button type="button" className="linklike" onClick={() => fileRef.current?.click()}>{batch ? t('choose more files') : t('choose files')}</button>.
            </p>
            <p className="muted drop-hint">
              {t('SF1 from LIS (.xls or .xlsx) · Class Master List (.docx) · Excel or CSV list')}. {t('One file for each class.')}
            </p>
          </div>
        )}
        {reading && <p className="muted" role="status">{t('Reading the files...')}</p>}
        {fileErr && <p className="error" role="alert">{fileErr}</p>}

        {batch && (
          <ul className="batch-list">
            {batch.map((e, i) => (
              <li key={e.id} className={e.error || problems[i] ? 'bad' : ''}>
                <div className="batch-top">
                  <span><strong>{e.name}</strong>{!e.error && <> &middot; {learnersIn(e.rows).length} {t(learnersIn(e.rows).length === 1 ? 'learner' : 'learners')}</>}</span>
                  <IconBtn sm icon="trash" variant="danger" label={t('Remove')} onClick={() => drop1(e.id)} />
                </div>
                {e.error ? <p className="error">{t(e.error)} {t('This file will be skipped.')}</p> : (
                  <>
                    <div className="batch-fields">
                      <div className="field">
                        <select value={e.grade} onChange={(x) => edit(e.id, 'grade', x.target.value)} aria-label={t('Grade level')}>
                          <option value="">{t('Choose...')}</option>
                          {GRADES.map((g) => <option key={g.value} value={g.value}>{t(g.label)}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <input value={e.section} onChange={(x) => edit(e.id, 'section', x.target.value)} placeholder={t('Section')} aria-label={t('Section')} autoComplete="off" />
                      </div>
                      <div className="field">
                        <input value={e.adviser} onChange={(x) => edit(e.id, 'adviser', x.target.value)} placeholder={t('Adviser (optional)')} aria-label={t('Adviser (optional)')} autoComplete="off" />
                      </div>
                    </div>
                    {problems[i] && <p className="warn-line">{t(problems[i])}</p>}
                    {yearDiffers(e.info) && <p className="warn-line">{fil ? `Para sa taong panuruan ${e.info.schoolYear} ang listahang ito, pero ${c.schoolYear} ang gamit ng app.` : `This list is for school year ${e.info.schoolYear}, but the app is on ${c.schoolYear}.`}</p>}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {file && (
          <p className="import-file" role="status">
            <strong>{file.name}</strong> &middot; {file.rows.length} {fil ? 'mag-aaral ang idaragdag kasama ng klase na ito' : `learner${file.rows.length === 1 ? '' : 's'} will be added with this class`}
            {' '}<IconBtn sm icon="trash" variant="danger" label={t('Remove')} onClick={() => { setFile(null); setFileErr('') }} />
          </p>
        )}
        {file && !(info?.grade && info?.section) && <p className="warn-line">{t('This file does not name its class. Choose the grade level and section above.')}</p>}
        {file && yearDiffers(info) && <p className="warn-line">{fil ? `Para sa taong panuruan ${info.schoolYear} ang listahang ito, pero ${c.schoolYear} ang gamit ng app.` : `This list is for school year ${info.schoolYear}, but the app is on ${c.schoolYear}.`}</p>}
        <p className="muted">{t('School year')} {c.schoolYear}. {t('Change it on the School page.')}</p>
        {err && <p className="error" role="alert">{t(err)}</p>}
        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{t('Cancel')}</button>
          <button type="submit" className="btn" disabled={reading || busy}>
            {initial.id ? t('Save')
              : batch ? (fil ? `Idagdag ang ${good.length} klase` : `Add ${good.length} ${good.length === 1 ? 'class' : 'classes'}`)
              : t('Add class')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
