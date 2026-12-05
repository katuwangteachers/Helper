import { useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { Icon } from '../components/Icons.jsx'
import { useT } from '../components/LangContext.jsx'
import { ReadOnlyNote, useLock } from '../components/ReadOnly.jsx'
import { gradeOf, readConsolidateFile } from '../lib/consolidateRead.js'
import { listFiles, saveFile, loadReports, removeFile, loadSettings, saveSettings } from '../lib/consolidateStore.js'
import { gradeIn, orderNames } from '../lib/consolidateSettings.js'
import ConsolidateSettingsDialog from '../components/ConsolidateSettingsDialog.jsx'
import IconBtn from '../components/IconBtn.jsx'
import ReportButtons from '../components/ReportPrint.jsx'
import { MatrixView, AnalysisView } from './ConsolidateReport.jsx'
import { matrix, matrixDoc, analysisDoc } from '../lib/consolidateMatrix.js'
import { flatten, choices, periodKey, consolidate, consolidateDoc, correctDoc, competencyDoc, correctResponses, competencyPool } from '../lib/consolidate.js'
import './resultsPage.css'

// Consolidator > Test Results (consolidator s2): import the template files the teachers sent (.xlsx / .xlsm), keep them in the school year,
// and list them with the sheets that were read. The files are kept in this school year.
// Same look as the other pages: the page frame, the card, the table and the chips; no new style.
const ACCEPT = '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12'
const ERRORS = { XLSB: '{file}: this is an .xlsb file, which cannot be read here. Open it in Excel, choose File > Save As > Excel Workbook (.xlsx), then import it again.', OLD: '{file}: this is an old .xls file, which cannot be read here. Open it in Excel, choose File > Save As > Excel Workbook (.xlsx), then import it again.', NOT_XLSX: '{file}: this is not an Excel file that can be read.', BIG: '{file}: the file is too big (over 12 MB).' }

export default function ConsolidatePage({ school = {}, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  // English only: "1 sheets" reads wrong, so a count of one takes the singular (Filipino keeps "sheet" as is)
  const one = (k, o) => { const t = fmt(k, o); return o.n === 1 ? t.replace(/^1 sheets have\b/, '1 sheet has').replace(/^1 sheets\b/, '1 sheet') : t }
  const { on: ro, lock } = useLock()
  const fileRef = useRef(null)
  const [files, setFiles] = useState(null) // null while loading
  const [notes, setNotes] = useState([])
  const [busy, setBusy] = useState(false)
  const [all, setAll] = useState([]) // every file with its reports, for the consolidated report
  const [per, setPer] = useState('')
  const [fClass, setFClass] = useState('') // filters of the file list
  const [fSubj, setFSubj] = useState('')
  const [fTeacher, setFTeacher] = useState('')
  const [pw, setPw] = useState('Quarter') // the word shown for the period: Quarter | Term (the files may use either; 1 = 1)
  const [subj, setSubj] = useState('')
  const [gr, setGr] = useState('all')
  const [view, setView] = useState('matrix') // matrix | analysis | scores | correct | comp
  const [settings, setSettings] = useState(() => ({ order: [], hidden: [], gradeMin: '', gradeMax: '', groups: [] })) // the gear: subject order, grade range, component subjects
  const [gearOpen, setGearOpen] = useState(false)
  const [ip, setIp] = useState('') // '' every sheet | non | only

  useEffect(() => { listFiles().then(setFiles).catch(() => setFiles([])) }, [])
  useEffect(() => { loadSettings().then(setSettings) }, [])

  useEffect(() => {
    let live = true
    if (!files) return undefined
    Promise.all(files.map(async (f) => ({ ...f, reports: await loadReports(f).catch(() => []) }))).then((x) => { if (live) setAll(x) })
    return () => { live = false }
  }, [files])
  const flat = useMemo(() => flatten(all), [all])
  const pick = useMemo(() => choices(flat.reports, pw), [flat, pw])
  const byId = useMemo(() => Object.fromEntries(all.map((f) => [f.id, f.reports || []])), [all]) // by id, so a file already read keeps its rows while the list reloads
  const keep = useMemo(() => new Set(flat.reports.map((r) => `${r.file}|${r.sheet}`)), [flat])
  // filter choices from every sheet read; "Complete" = the grade has both IP and Non-IP sheets for that subject and period (a sheet with no IP tag, like "_Mat", counts as the Non-IP side)
  const doneKey = (r) => `${gradeOf(r.sec) || r.sec}|${r.subj}|${periodKey(r.per)}`
  const opts = useMemo(() => {
    const all0 = all.flatMap((f) => f.reports || [])
    const u = (xs) => [...new Set(xs.filter(Boolean))]
    return {
      classes: u(all0.map((r) => r.sec)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      subjects: u(all0.map((r) => r.subj)).sort(),
      teachers: u(all0.map((r) => r.by)).sort(),
    }
  }, [all])
  const complete = useMemo(() => {
    const m = new Map()
    for (const r of flat.reports) { const k = doneKey(r); const v = m.get(k) || { ip: false, non: false }; if (r.ip === 'IP') v.ip = true; else v.non = true; m.set(k, v) }
    return new Set([...m].filter(([, v]) => v.ip && v.non).map(([k]) => k))
  }, [flat])
  const filtering = !!(fClass || fSubj || fTeacher)
  const match = (r) => (!fClass || r.sec === fClass) && (!fSubj || r.subj === fSubj) && (!fTeacher || r.by === fTeacher)
  const per0 = pick.periods.some((p) => p.id === per) ? per : pick.periods[0]?.id || ''
  const subj0 = pick.subjects.includes(subj) ? subj : pick.subjects[0] || ''
  const rep = useMemo(() => consolidate(flat.reports, { period: per0, subject: subj0, ip }), [flat, per0, subj0, ip])
  const gradesIn = useMemo(() => rep.grades.filter((g) => gradeIn(g.grade, settings)), [rep, settings])
  const shown = gr === 'all' || !gradesIn.some((g) => g.grade === gr) ? gradesIn : gradesIn.filter((g) => g.grade === gr)
  const periodText = pick.periods.find((p) => p.id === per0)?.label || ''
  const mat = useMemo(() => matrix(flat.reports, { period: per0, ip, settings }), [flat, per0, ip, settings])
  const doc = useMemo(() => {
    if (view === 'matrix' || view === 'analysis') {
      if (!mat.rows.length) return null
      return (view === 'matrix' ? matrixDoc : analysisDoc)({ m: mat, periodText, year: school.schoolYear })
    }
    if (!shown.length) return null
    const o = { grades: shown, subject: subj0, periodText, year: school.schoolYear }
    if (view === 'correct') return correctDoc(o)
    if (view === 'comp') return competencyDoc(o)
    return consolidateDoc({ ...o, mixedNote: shown.some((g) => g.total.mixedHps), dupes: flat.dupes, all: gradesIn.length === rep.grades.length ? rep.total : null })
  }, [shown, mat, subj0, periodText, school.schoolYear, flat.dupes, rep.total, gradesIn, rep.grades, view])
  const grade0 = shown.length === gradesIn.length ? 'all' : gr

  async function onPick(e) {
    const picked = [...(e.target.files || [])]
    e.target.value = ''
    if (!picked.length || ro) return
    setBusy(true); setNotes([])
    const out = []
    for (const file of picked) {
      try {
        const res = await readConsolidateFile(await file.arrayBuffer(), file.name)
        if (!res.reports.length) { out.push({ bad: true, text: fmt('{file}: no sheet with scores was found. Blank templates have nothing to consolidate yet.', { file: file.name }) }); continue }
        const saved = await saveFile({ name: file.name, reports: res.reports, skipped: res.skipped.length, ignored: res.ignored, why: { empty: res.skipped.filter((x) => x.why === 'empty').length, unclear: res.skipped.filter((x) => x.why === 'unclear').length } })
        setFiles(saved.files)
      } catch (err) {
        const known = ERRORS[err?.code]
        const text = known ? fmt(known, { file: file.name }) : err?.message === 'FULL' ? tr('No more room for files in this school year. Remove some files first.') : err?.name === 'ReadOnlyError' ? tr('Read only: this school year is archived.') : fmt('{file}: it could not be saved. Try again.', { file: file.name }) + (err?.message ? ` (${String(err.message).slice(0, 80)})` : '')
        out.push({ bad: true, text })
      }
    }
    setNotes(out) ; setBusy(false)
  }

  async function onRemove(id) {
    if (ro) return
    setBusy(true)
    try { const next = await removeFile(id); setAll((a) => a.filter((f) => f.id !== id)); setFiles(next) } catch { setNotes([{ bad: true, text: tr('The file could not be removed. Try again.') }]) }
    setBusy(false)
  }

  const picker = <input ref={fileRef} type="file" multiple accept={ACCEPT} hidden onChange={onPick} />
  const importBtn = (
    <button type="button" className="btn" disabled={busy || ro} {...lock()} onClick={() => fileRef.current?.click()}>
      <Icon name="template" size={16} /> {busy ? tr('Working…') : tr('Import templates')}
    </button>
  )
  const period = (p) => (p?.n === 'D' ? 'Diagnostic' : p?.n ? `${tr(pw)} ${p.n}`.trim() : p?.x || '')

  return (
    <section className="page wide">
      <PageHeader id="consolidate-results" onGo={onGo} />
      <ReadOnlyNote />
      {picker}
      {notes.length > 0 && (
        <div className="card" role="status">
          {notes.map((n, i) => <p key={i} className={n.bad ? 'save-note rs-note warn' : 'save-note rs-note'}>{n.text}</p>)}
        </div>
      )}
      {files && !files.length ? (
        <div className="card empty-state">
          <h3>{tr('No files imported yet')}</h3>
          <p className="muted">{tr('The test result templates you import are listed here, then consolidated into one report.')}</p>
          <p className="muted">{tr('Pick the .xlsx or .xlsm files the teachers sent. You can pick many at once.')}</p>
          <div className="actions" style={{ justifyContent: 'center' }}>{importBtn}</div>
        </div>
      ) : files && (
        <div className="card">
          <div className="rs-bar cs-top">
            <h3 style={{ margin: 0 }}>{tr('Imported files')} <span className="chip">{files.length}</span></h3>
            {importBtn}
          </div>
          <div className="rs-bar cs-filters">
            <label className="field"><span>{tr('Class')}</span>
              <select value={fClass} onChange={(e) => setFClass(e.target.value)}><option value="">{tr('All classes')}</option>{opts.classes.map((x) => <option key={x} value={x}>{x}</option>)}</select>
            </label>
            <label className="field"><span>{tr('Subject')}</span>
              <select value={fSubj} onChange={(e) => setFSubj(e.target.value)}><option value="">{tr('All subjects')}</option>{opts.subjects.map((x) => <option key={x} value={x}>{x}</option>)}</select>
            </label>
            <label className="field"><span>{tr('Teacher')}</span>
              <select value={fTeacher} onChange={(e) => setFTeacher(e.target.value)}><option value="">{tr('All teachers')}</option>{opts.teachers.map((x) => <option key={x} value={x}>{x}</option>)}</select>
            </label>
            {filtering && <button type="button" className="btn secondary" onClick={() => { setFClass(''); setFSubj(''); setFTeacher('') }}>{tr('Clear filters')}</button>}
          </div>
          <div className="table-wrap">
            <table className="table cs-files">
              <thead><tr><th>{tr('File')}</th><th>Sheet</th><th>{tr('Class')}</th><th>{tr('Subject')}</th><th>{tr('Period')}</th><th>{tr('Cases')}</th><th>MPS</th><th>{tr('Teacher')}</th><th>{tr('Status')}</th><th aria-label={tr('Actions')} /></tr></thead>
              <tbody>
                {files.map((f) => {
                  const reps = byId[f.id] // undefined while the file's sheets are loading
                  const rows = (reps || []).filter(match)
                  if (filtering && !rows.length) return null
                  const span = Math.max(1, rows.length + (f.skipped && !filtering ? 1 : 0))
                  const fileCells = (
                    <>
                      <td className="cs-name" rowSpan={span} title={`${f.name} · ${new Date(f.at).toLocaleDateString()}`}>
                        <div className="cs-fname">{f.name}</div>
                        <small className="muted">{new Date(f.at).toLocaleDateString()} · {f.n} {f.n === 1 ? tr('Sheets').toLowerCase().replace(/^mga /, '').replace(/s$/, '') : tr('Sheets').toLowerCase()}</small>
                      </td>
                    </>
                  )
                  const remove = (
                    <td className="row-actions">
                      <div className="row-float"><button type="button" className="icon-btn fab danger" disabled={busy || ro} {...lock()} title={tr('Remove file')} aria-label={`${tr('Remove file')} ${f.name}`} onClick={() => onRemove(f.id)}><Icon name="trash" size={16} /></button></div>
                    </td>
                  )
                  const skipRow = f.skipped && !filtering ? (
                    <tr key={f.id + '-skip'} className="cs-skip">
                      {!rows.length && fileCells}
                      <td colSpan={8}><span className="chip warn" title={[f.empty && one('{n} sheets have no scores yet', { n: f.empty }), f.unclear && one('{n} sheets have no section or subject', { n: f.unclear })].filter(Boolean).join('; ')}>{f.skipped} {tr('left out')}</span> <span className="muted">{[f.empty && one('{n} sheets have no scores yet', { n: f.empty }), f.unclear && one('{n} sheets have no section or subject', { n: f.unclear })].filter(Boolean).join('; ')}</span></td>
                      {remove}
                    </tr>
                  ) : null
                  if (!rows.length) return skipRow || (
                    <tr key={f.id}>{fileCells}<td colSpan={8} className="muted">{reps ? '–' : '…'}</td>{remove}</tr>
                  )
                  return [
                    ...rows.map((s, i) => {
                      const dup = !keep.has(`${f.name}|${s.sheet}`)
                      const done = !dup && complete.has(`${s.sec}|${s.subj}|${periodKey(s.per)}`)
                      return (
                        <tr key={f.id + '-' + i} className={dup ? 'cs-dup' : ''}>
                          {i === 0 && fileCells}
                          <td className="cs-cut" title={s.sheet}>{s.sheet}</td>
                          <td className="cs-cut" title={s.sec}>{s.sec}</td>
                          <td className="cs-cut" title={s.subj}>{s.subj}{s.ip ? <> <span className="chip">{s.ip}</span></> : null}</td>
                          <td>{period(s.per)}</td>
                          <td>{s.n}</td>
                          <td>{s.mps === null || s.mps === undefined ? '–' : `${s.mps}%`}</td>
                          <td className="cs-cut" title={s.by}>{s.by || '–'}</td>
                          <td>
                            {done ? <span className="chip good" title={tr('Has both its IP and its Non-IP sheet.')}>{tr('Complete')}</span> : null}
                            {dup ? <span className="chip warn" title={tr('The same section, subject and period came in another file; only the newest import is counted.')}>{tr('duplicate')}</span> : null}
                            {s.warn ? <span className="chip warn" title={s.warn}>!</span> : null}
                            {s.note || s.hsoNote ? <span className="chip warn" title={[s.note, s.hsoNote].filter(Boolean).join(' ')}>i</span> : null}
                            {!dup && !done && !s.warn && !s.note && !s.hsoNote ? '–' : null}
                          </td>
                          {remove}
                        </tr>
                      )
                    }),
                    skipRow,
                  ]
                })}
              </tbody>
            </table>
          </div>
          <p className="muted rs-foot">{tr('The files are kept in this school year.')}</p>
        </div>
      )}

      {files && files.length > 0 && flat.reports.length > 0 && (
        <div className="card cs-card">
          <IconBtn icon="gear" className="cs-gear" label={tr('Report settings')} {...lock()} onClick={() => setGearOpen(true)} />
          <div className="rs-bar cs-bar">
            <h3>{tr('Consolidated report')}</h3>
            <label className="field"><span>{tr('Period')}</span>
              <select value={per0} onChange={(e) => setPer(e.target.value)}>{pick.periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            </label>
            <label className="field"><span>{tr('Call it')}</span>
              <select value={pw} onChange={(e) => setPw(e.target.value)}><option value="Quarter">{tr('Quarter')}</option><option value="Term">{tr('Term')}</option></select>
            </label>
            {view !== 'matrix' && view !== 'analysis' && <label className="field"><span>{tr('Subject')}</span>
              <select value={subj0} onChange={(e) => setSubj(e.target.value)}>{orderNames(pick.subjects, settings.order).map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </label>}
            <label className="field"><span>{tr('Sheets')}</span>
              <select value={ip} onChange={(e) => setIp(e.target.value)}>
                <option value="">{tr('All sheets')}</option><option value="non">{tr('Without IP sheets')}</option><option value="only">{tr('IP sheets only')}</option>
              </select>
            </label>
            <ReportButtons school={school} doc={doc} fileName={`${view === 'matrix' ? 'Consolidated test result' : view === 'analysis' ? 'Analysis' : view === 'correct' ? 'Correct responses' : view === 'comp' ? 'Competencies' : 'Consolidated'} ${subj0} ${periodText} - ${school.schoolYear || 'school year'}`.replace(/[\\/:*?"<>|]+/g, ' ')} />
          </div>
          <div className="seg" role="group" aria-label={tr('Report')} style={{ flexWrap: 'wrap', margin: '6px 0' }}>
            <button type="button" className={view === 'matrix' ? 'on' : ''} onClick={() => setView('matrix')}>{tr('Consolidated test result')}</button>
            <button type="button" className={view === 'analysis' ? 'on' : ''} onClick={() => setView('analysis')}>{tr('Analysis')}</button>
            <button type="button" className={view === 'scores' ? 'on' : ''} onClick={() => setView('scores')}>{tr('By section')}</button>
            <button type="button" className={view === 'correct' ? 'on' : ''} onClick={() => setView('correct')}>{tr('Correct responses')}</button>
            <button type="button" className={view === 'comp' ? 'on' : ''} onClick={() => setView('comp')}>{tr('Competencies')}</button>
          </div>
          {view === 'matrix' && <MatrixView m={mat} tr={tr} />}
          {view === 'analysis' && <AnalysisView m={mat} tr={tr} />}
          {view !== 'matrix' && view !== 'analysis' && gradesIn.length > 1 && (
            <div className="seg" role="group" aria-label={tr('Grade level')} style={{ flexWrap: 'wrap', margin: '6px 0' }}>
              <button type="button" className={grade0 === 'all' ? 'on' : ''} onClick={() => setGr('all')}>{tr('All grades')}</button>
              {gradesIn.map((g) => <button type="button" key={g.grade} className={grade0 === g.grade ? 'on' : ''} onClick={() => setGr(g.grade)}>{tr('Grade')} {g.grade}</button>)}
            </div>
          )}
          {view === 'correct' && shown.map((g) => <CorrectBlock key={g.grade} g={g} tr={tr} fmt={one} />)}
          {view === 'comp' && shown.map((g) => <CompBlock key={g.grade} g={g} tr={tr} />)}
          {view === 'scores' && shown.map((g) => (
            <div key={g.grade}>
              <h4 className="rs-h">{tr('Grade')} {g.grade} <span className="chip">{g.total.sections}</span></h4>
              <div className="table-wrap">
                <table className="table rs-t">
                  <thead><tr><th>{tr('Section')}</th><th className="rs-n">{tr('Cases')}</th><th className="rs-n">{tr('Highest possible score')}</th><th className="rs-n">{tr('Highest score')}</th><th className="rs-n">{tr('Lowest score')}</th><th className="rs-n">MPS</th><th>{tr('Level')}</th><th>{tr('Teacher')}</th></tr></thead>
                  <tbody>
                    {g.rows.map((r, i) => (
                      <tr key={i}>
                        <td>{r.sec}{r.ip ? <> <span className="chip">{r.ip}</span></> : null}</td>
                        <td className="rs-n">{r.n}</td><td className="rs-n">{r.hps ?? '–'}</td><td className="rs-n">{r.hso ?? '–'}</td><td className="rs-n">{r.lso ?? '–'}</td>
                        <td className="rs-n"><b>{r.mps === null || r.mps === undefined ? '–' : `${r.mps}%`}</b>{r.warn ? <> <span className="chip warn" title={r.warn}>!</span></> : null}</td>
                        <td>{r.level ? tr(r.level) : '–'}</td><td>{r.by || '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>{tr('Grade')} {g.grade} – {tr('all sections')}</th>
                      <th className="rs-n">{g.total.n}</th><th className="rs-n">{g.total.hps ?? '–'}</th><th className="rs-n">{g.total.hso ?? '–'}</th><th className="rs-n">{g.total.lso ?? '–'}</th>
                      <th className="rs-n">{g.total.mps === null ? '–' : `${g.total.mps}%`}</th><th>{g.total.level ? tr(g.total.level) : '–'}</th><th />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ))}
          {view === 'scores' && gradesIn.length > 1 && gradesIn.length === rep.grades.length && grade0 === 'all' && (
            <p className="rs-h"><b>{tr('All grades')}:</b> {rep.total.n} {tr('Cases')}, MPS {rep.total.mps === null ? '–' : `${rep.total.mps}%`}{rep.total.level ? ` (${tr(rep.total.level)})` : ''}</p>
          )}
          {view === 'scores' && shown.some((g) => g.total.mixedHps) && <p className="muted rs-foot">{tr('Sections with a different highest possible score are pooled by each learner’s percentage.')}</p>}
          {flat.dupes > 0 && <p className="muted rs-foot">{one('{n} sheets sent twice: only the newest import is counted.', { n: flat.dupes })}</p>}
        </div>
      )}
      {gearOpen && (
        <ConsolidateSettingsDialog initial={settings} subjects={opts.subjects} onClose={() => setGearOpen(false)}
          onSave={async (next) => { setSettings(await saveSettings(next)); setGearOpen(false) }} />
      )}
    </section>
  )
}

// s5: one grade's correct responses (per item, with the frequency of scores) and its learning competencies. Same table classes as the scores table.
function CorrectBlock({ g, tr, fmt }) {
  const c = correctResponses(g.rows)
  return (
    <div>
      <h4 className="rs-h">{tr('Grade')} {g.grade} <span className="chip">{g.total.sections}</span></h4>
      {!c.items.length ? <p className="muted">{tr('No correct-response figures were found in these sheets. Import the files again if they were imported before this version.')}</p> : (
        <div className="rs-split">
          <div className="table-wrap rs-wrap">
            <table className="table rs-t">
              <thead><tr><th>{tr('Item')}</th><th className="rs-n">{tr('Correct responses')}</th><th className="rs-n">{tr('Learners')}</th><th className="rs-n">{tr('% mastery')}</th><th>{tr('Interpretation')}</th></tr></thead>
              <tbody>{c.items.map((x) => <tr key={x.k}><td>{x.k}</td><td className="rs-n">{x.e}</td><td className="rs-n">{x.n}</td><td className="rs-n"><b>{x.pct ?? '–'}</b></td><td>{x.text ? tr(x.text) : '–'}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="table-wrap rs-wrap">
            <table className="table rs-t">
              <thead><tr><th>{tr('Score')}</th><th className="rs-n">{tr('Learners')}</th></tr></thead>
              <tbody>{c.freq.map((x) => <tr key={x.s} className={x.f ? '' : 'rs-dim'}><td>{x.s}</td><td className="rs-n">{x.f || '–'}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
      {c.without > 0 && c.items.length > 0 && <p className="muted rs-foot">{one('{n} sheets without correct-response figures are left out.', { n: c.without })}</p>}
      {c.warn > 0 && <p className="muted rs-foot">{one('{n} sheets have score frequencies that do not add up to their cases.', { n: c.warn })}</p>}
    </div>
  )
}

function CompBlock({ g, tr }) {
  const rows = competencyPool(g.rows)
  return (
    <div>
      <h4 className="rs-h">{tr('Grade')} {g.grade} <span className="chip">{g.total.sections}</span></h4>
      {!rows.length ? <p className="muted">{tr('No learning competencies were found in these sheets.')}</p> : (
        <div className="table-wrap">
          <table className="table rs-t cs-comp">
            <thead><tr><th>LC</th><th>{tr('Learning competency')}</th><th className="rs-n">{tr('Items')}</th><th className="rs-n">{tr('Total score')}</th><th className="rs-n">MPS</th><th>{tr('Interpretation')}</th><th className="rs-n">{tr('Sections')}</th></tr></thead>
            <tbody>{rows.map((x, i) => <tr key={i}><td>{x.no}</td><td>{x.t}</td><td className="rs-n">{x.i ?? '–'}</td><td className="rs-n">{x.s}</td><td className="rs-n"><b>{x.pct === null ? '–' : `${x.pct}%`}</b></td><td>{x.text ? tr(x.text) : '–'}</td><td className="rs-n">{x.sections}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}
