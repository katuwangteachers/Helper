import { useMemo, useRef, useState } from 'react'
import { Icon } from './Icons.jsx'
import IconBtn from './IconBtn.jsx'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { classLabel } from '../lib/classes.js'
import * as E from '../lib/ecr.js'
import { readRecordFiles, joinRecordReads, matchLearners, applySheet, presetFor } from '../lib/ecrImport.js'
import './importDialog.css'
import './recordImport.css'

const gradeNo = (g) => String(parseInt(String(g ?? ''), 10) || String(g ?? '').trim().toLowerCase())
const plain = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
const weightText = (rec, w) => E.compsOf(rec).map((c, i) => (w[i] ? `${c.short} ${w[i]}%` : '')).filter(Boolean).join(' · ')

// Each sheet starts on the term it names (the first sheet that names a term gets it), ticked.
function firstPick(sheets) {
  const used = new Set()
  const next = {}
  sheets.forEach((s, i) => { const t = s.term && !used.has(s.term) ? s.term : ''; if (t) used.add(t); next[i] = { on: !!t, term: t } })
  return next
}

// Import an existing Excel class record (DepEd e-class record: one sheet per term) into the open class and subject.
// The file's learners are matched to the class by name; nothing is saved until "Import" is pressed.
export default function RecordImportDialog({ classes, cls, subject, rec, learners, year, initial, onApply, onSwitch, onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [file, setFile] = useState(initial || null) // { name, sheets, skipped }
  const [pick, setPick] = useState(() => (initial ? firstPick(initial.sheets) : {})) // sheet index -> { on, term }
  const [useWeights, setUseWeights] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const ref = useRef(null)

  // one or several files (the Term 1, Term 2 and Term 3 files of one download); new files are added to the ones already read
  const load = async (list) => {
    const picked = [...(list || [])].filter(Boolean)
    if (!picked.length) return
    setErr('')
    if (picked.some((f) => f.size > 8 * 1024 * 1024)) return setErr('That file is too big.')
    try {
      const r = await readRecordFiles(await Promise.all(picked.map(async (f) => ({ name: f.name, buffer: await f.arrayBuffer() }))))
      const next = file ? joinRecordReads(file, r) : r
      setFile(next); setPick(firstPick(next.sheets)); setUseWeights(true)
    } catch (e) { setErr(e.message || 'Could not read that file.') }
  }
  const onFile = (e) => { const f = [...(e.target.files || [])]; e.target.value = ''; load(f) }
  const drop = (e) => { e.preventDefault(); setOver(false); load([...(e.dataTransfer.files || [])]) }

  // what each sheet of the file would do, and what the record becomes when they are all applied one after the other
  const plan = useMemo(() => {
    if (!file) return null
    const first = file.sheets[0]
    let out = rec
    const rows = file.sheets.map((s, i) => {
      const ids = matchLearners(s.learners, learners).map((l) => l?.id || null)
      const p = pick[i] || { on: false, term: '' }
      const row = { s, i, ids, p, unmatched: s.learners.filter((_, k) => !ids[k]).map((l) => l.name), matched: ids.filter(Boolean).length }
      if (p.on && p.term) {
        const res = applySheet(out, p.term, s, ids, { weights: useWeights, grade: cls.grade })
        row.error = res.error; row.stats = res.stats
        row.linked = Object.values(out.terms[p.term].cols).flat().filter((c) => c.testId).length
        if (!res.error) out = res.rec
      }
      return row
    })
    const taken = {}
    for (const r of rows) if (r.p.on && r.p.term) taken[r.p.term] = (taken[r.p.term] || 0) + 1
    const clash = Object.values(taken).some((n) => n > 1)
    const w = presetFor(rec, first, cls.grade)
    const weightsDiffer = !!w && (w.preset !== rec.preset || (w.weights && w.weights.some((v, i) => v !== rec.weights[i])))
    return { rows, out, clash, first, weightsDiffer, weightsNew: w }
  }, [file, pick, useWeights, rec, learners, cls.grade])

  const chosen = plan ? plan.rows.filter((r) => r.p.on && r.p.term && !r.error) : []
  const info = plan?.first.info
  const fileClass = info?.grade && info?.section ? { grade: info.grade, section: info.section } : null
  const sameClass = !fileClass || (gradeNo(fileClass.grade) === gradeNo(cls.grade) && plain(fileClass.section) === plain(cls.section))
  const other = !sameClass ? classes.find((c) => gradeNo(c.grade) === gradeNo(fileClass.grade) && plain(c.section) === plain(fileClass.section)) : null
  const sameSubject = !info?.subject || E.subjectSlug(info.subject) === E.subjectSlug(subject)
  const yearDiffers = info?.schoolYear && year && info.schoolYear.replace(/\s/g, '') !== String(year).replace(/\s/g, '')
  const total = chosen.reduce((n, r) => n + r.stats.scores, 0)
  const replaced = chosen.reduce((n, r) => n + r.stats.replaced, 0)
  const fileLabel = fileClass ? classLabel({ grade: fileClass.grade, section: fileClass.section }) : ''
  const askWeights = !!plan && !!plan.weightsNew && plan.weightsDiffer

  const go = async () => {
    setBusy(true)
    try { await onApply(plan.out, chosen.map((r) => r.p.term).sort()) } finally { setBusy(false) }
  }

  const fileCount = file?.files?.length || (file ? 1 : 0)
  const fileTitle = fileCount > 1 ? fmt('{n} files', { n: fileCount }) : (file?.files?.[0] || file?.name || '')
  const mixed = !!file && file.sheets.some((s) => {
    const i = s.info || {}, f = info || {}
    return gradeNo(i.grade) !== gradeNo(f.grade) || plain(i.section) !== plain(f.section) || (i.subject && f.subject && E.subjectSlug(i.subject) !== E.subjectSlug(f.subject))
  })

  return (
    <Modal title={tr('Import class record')} onClose={onClose} wide className="ri-modal">
      <div className={`drop ri-drop ${over ? 'over' : ''} ${file ? 'compact' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <input ref={ref} type="file" multiple hidden onChange={onFile} accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
        <span className="ri-drop-ico" aria-hidden="true"><Icon name="upload" size={file ? 18 : 24} /></span>
        <div className="ri-drop-text">
          <p className="drop-main">
            {file ? tr('Add more files, or drop them here:') : tr('Drop files here, or')}{' '}
            <button type="button" className="linklike" onClick={() => ref.current?.click()}>{file ? tr('Add files') : tr('choose files')}</button>.
          </p>
          {!file && <p className="muted drop-hint">{tr('Your e-class record (Excel .xlsx): the Term 1, 2 and 3 files together, or one file with a sheet for each term. The highest possible scores and the scores are read; the grades are computed again by Katuwang.')}</p>}
        </div>
      </div>
      {err && <p className="ri-callout bad" role="alert">{tr(err)}</p>}

      {file && plan && (
        <>
          <div className="ri-file" role="status">
            <div className="ri-file-main">
              <strong className="ri-file-name">{fileTitle}</strong>
              <div className="chips ri-chips">
                {fileLabel && <span className="chip">{fileLabel}</span>}
                {info?.subject && <span className="chip">{info.subject}</span>}
                {info?.schoolYear && <span className="chip">SY {info.schoolYear}</span>}
              </div>
            </div>
            <IconBtn sm icon="trash" variant="danger" label={tr('Remove')} onClick={() => { setFile(null); setErr('') }} />
          </div>
          <p className="ri-into"><span className="ri-into-k">{tr('Into')}</span> {fmt('{c} · {s}', { c: classLabel(cls), s: subject })}</p>

          {!sameClass && (
            <p className="ri-callout warn" role="alert">
              {fmt('This file is for {c}, but {o} is open. The learners may not match.', { c: fileLabel, o: classLabel(cls) })}{' '}
              {other && <button type="button" className="linklike" onClick={() => onSwitch(other.id, info.subject, file)}>{fmt('Go to {c}', { c: classLabel(other) })}</button>}
            </p>
          )}
          {sameClass && !sameSubject && <p className="ri-callout warn" role="alert">{fmt('This file is for {f}, but the subject here is {s}.', { f: info.subject, s: subject })}</p>}
          {yearDiffers && <p className="ri-callout warn" role="alert">{fmt('This file is for school year {f}, but the app is on {y}.', { f: info.schoolYear, y: year })}</p>}
          {mixed && <p className="ri-callout warn" role="alert">{tr('These files are not all for the same class and subject.')}</p>}

          <ul className="ri-sheets">
            {plan.rows.map((r) => {
              const off = !r.p.on || !r.p.term
              return (
                <li key={r.i} className={`ri-sheet ${off ? 'off' : ''} ${r.error ? 'bad' : ''}`}>
                  <div className="ri-sheet-top">
                    <label className="ri-pick">
                      <input type="checkbox" aria-label={fmt('Import the sheet {n}', { n: r.s.name })} checked={r.p.on} disabled={!r.p.term}
                        onChange={(e) => setPick((p) => ({ ...p, [r.i]: { ...p[r.i], on: e.target.checked } }))} />
                      <span className="ri-sheet-name">
                        <b>{r.s.name}</b>
                        {fileCount > 1 && r.s.from && <small className="muted" title={r.s.from}>{r.s.from}</small>}
                      </span>
                    </label>
                    <span className="ri-arrow" aria-hidden="true"><Icon name="arrow" size={16} /></span>
                    <div className="field ri-term">
                      <select aria-label={fmt('Term for the sheet {n}', { n: r.s.name })} value={r.p.term}
                        onChange={(e) => setPick((p) => ({ ...p, [r.i]: { on: !!e.target.value, term: e.target.value } }))}>
                        <option value="">{tr('Choose a term')}</option>
                        {E.ECR_TERMS.map((t) => <option key={t} value={t}>{tr(`Term ${t}`)}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="chips ri-chips">
                    <span className={`chip ${r.matched < r.s.learners.length ? 'dim' : ''}`}><b>{r.matched}</b> {fmt('of {b} learners', { b: r.s.learners.length })}</span>
                    {r.stats && <span className="chip"><b>{r.stats.scores}</b> {tr('scores')}</span>}
                    {r.stats && <span className="chip"><b>{r.stats.columns}</b> {tr('columns')}</span>}
                  </div>
                  {r.stats && r.stats.scores === 0 && <p className="muted ri-note">{tr('No scores in this sheet yet.')}</p>}
                  {r.error && <p className="ri-callout bad" role="alert">{tr(r.error)}</p>}
                  {!off && !r.error && (
                    <>
                      {r.stats.replaced > 0 && <p className="ri-callout warn">{fmt('{tn} already has {n} score(s). They will be replaced.', { tn: tr(`Term ${r.p.term}`), n: r.stats.replaced })}</p>}
                      {r.linked > 0 && <p className="ri-callout warn">{fmt('{n} column(s) of {tn} are linked to a test. They become typed columns.', { n: r.linked, tn: tr(`Term ${r.p.term}`) })}</p>}
                      {(r.stats.notNumber + r.stats.tooHigh + r.stats.noColumn) > 0 && (
                        <p className="muted ri-note">{fmt('{n} cell(s) were not used: {a} not a number (for example A or ABS), {b} above the highest possible score, {c} in a column with no highest possible score.', { n: r.stats.notNumber + r.stats.tooHigh + r.stats.noColumn, a: r.stats.notNumber, b: r.stats.tooHigh, c: r.stats.noColumn })}</p>
                      )}
                    </>
                  )}
                  {r.unmatched.length > 0 && (
                    <details className="ri-miss">
                      <summary className="ri-callout warn">{fmt('{n} learner(s) in the file are not in this class. Their scores are not imported.', { n: r.unmatched.length })}</summary>
                      <p className="muted ri-note">{r.unmatched.join('; ')}</p>
                      <p className="muted ri-note">{tr('Add them in Classes (or fix the spelling there), then import again. Names are matched as last name, first name and middle name.')}</p>
                    </details>
                  )}
                </li>
              )
            })}
          </ul>
          {plan.clash && <p className="ri-callout bad" role="alert">{tr('Two sheets are set to the same term. Choose a different term for one of them.')}</p>}
          {file.skipped.length > 0 && <p className="muted ri-note">{fmt('Not read (no term sheet): {list}.', { list: file.skipped.join(', ') })}</p>}

          {askWeights && (
            <label className="ri-check">
              <input type="checkbox" checked={useWeights} onChange={(e) => setUseWeights(e.target.checked)} />
              <span>
                {fmt('Use the weights of the file ({w}). They apply to every term of this subject.', { w: plan.first.weights ? weightText(rec, plan.first.weights) : tr('GMRC / Values Education (by domain)') })}
                {' '}<span className="muted">{fmt('Now: {w}.', { w: weightText(rec, rec.weights) })}</span>
              </span>
            </label>
          )}
          {chosen.length > 0 && learners.length > 0 && <p className="muted ri-note">{fmt('{n} learner(s) of this class have no row in the file.', { n: learners.filter((l) => !chosen[0].ids.includes(l.id)).length })}</p>}
        </>
      )}

      <div className="modal-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
        <button type="button" className="btn" disabled={!chosen.length || plan?.clash || busy} onClick={go}>
          {chosen.length ? fmt('Import {n} score(s)', { n: total }) : tr('Import')}
        </button>
      </div>
    </Modal>
  )
}
