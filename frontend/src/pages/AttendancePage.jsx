import { useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import Skeleton from '../components/Skeleton.jsx'
import AttendancePrint from '../components/AttendancePrint.jsx'
import PrintPreview from '../components/PrintPreview.jsx'
import IconBtn from '../components/IconBtn.jsx'
import AttendanceImportDialog from '../components/AttendanceImportDialog.jsx'
import { AttendanceSetupDialog, LearnerStatusDialog } from '../components/AttendanceSetupDialogs.jsx'
import { getMeta } from '../db/db.js'
import { cleanSetup, dateWords, defaultSetup, lockOf, outsideDays, statusText } from '../lib/attendanceSetup.js'
import { loadSetup, saveSetup, saveStatus } from '../lib/attendanceSetupStore.js'
import { paperOf } from '../lib/sheet.js'
import { useT } from '../components/LangContext.jsx'
import { ReadOnlyNote, useLock } from '../components/ReadOnly.jsx'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { classLabel, gradeLabel, learnerName } from '../lib/classes.js'
import { attendanceMeta, attendanceTable, defaultMonth, monthLabel, nextMark, schoolYearMonths } from '../lib/attendance.js'
import { loadAttendance, saveChanges, saveMark, saveOff } from '../lib/attendanceStore.js'
import { attendanceXlsx } from '../lib/attendanceXlsx.js'
import { classStem } from '../lib/fileNames.js'
import './resultsPage.css'
import './attendancePage.css'
import IpFilter from '../components/IpFilter.jsx'
import { ipSplit, ipSuffix } from '../lib/ipFilter.js'

const SHOWN = { A: 'A', L: 'L' }
const SUMMARY = [
  ['Registered learners', 'enrolled', ''], ['Absences', 'absent', ''], ['Tardies', 'late', ''],
  ['Average daily attendance', 'ada', ''], ['Percentage of attendance', 'pct', '%'], ['Absent 5 school days in a row', 'five', ''],
]

// The attendance record (ecrprev S3), the DepEd SF2: one class and one month at a time. Tap a day to go present, absent (A), late (L), present.
// Tap a day number to mark a no-class day (holiday, typhoon). Marks are saved one tap at a time in the school year database.
export default function AttendancePage({ school, schoolDone, onGo }) {
  const tr = useT()
  const { on: ro, lock: lock2 } = useLock()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const year = school.schoolYear
  const months = useMemo(() => { const m = schoolYearMonths(year); return m.length ? m : [defaultMonth(year)] }, [year])
  const [data, setData] = useState({ classes: [], learners: [], ready: false })
  const [classId, setClassId] = useState('')
  const [month, setMonth] = useState(() => defaultMonth(year))
  const [att, setAtt] = useState({ key: '', marks: {}, off: {} })
  const [error, setError] = useState('')
  const [carry, setCarry] = useState(null) // an import file waiting for the month it names to open
  const [preview, setPreview] = useState(false)
  const [setup, setSetup] = useState(() => defaultSetup(year)) // first and last day of classes, start of Term 2
  const [status, setStatus] = useState({}) // learnerId -> { kind, date, reason }
  const [dialog, setDialog] = useState(null) // { type: 'setup' } | { type: 'who', learner }
  const [paperId, setPaperId] = useState('a4')
  const [pending, setPending] = useState('') // a day with marks, waiting for the second tap that makes it a no-class day
  const queue = useRef(Promise.resolve())
  const key = `${classId}|${month}`

  useEffect(() => {
    (async () => {
      const [classes, learners] = await Promise.all([listClasses(year), listAllLearners()])
      setData({ classes, learners, ready: true })
      setClassId((id) => (classes.some((c) => c.id === id) ? id : classes[0]?.id || ''))
    })().catch(() => setError('Could not read the saved data.'))
  }, [year])
  useEffect(() => { loadSetup(year).then((r) => { setSetup(r.setup); setStatus(r.status) }).catch(() => { setSetup(cleanSetup(null, year)); setStatus({}) }) }, [year])
  useEffect(() => { getMeta('reportPaper', 'a4').then((p) => setPaperId(String(p || 'a4'))).catch(() => {}) }, [])
  useEffect(() => { setMonth((m) => (months.includes(m) ? m : defaultMonth(year))) }, [months, year])

  const read = () => loadAttendance(classId, month).then((r) => ({ key, ...r }))
  useEffect(() => {
    if (!classId) return undefined
    let live = true
    setPending(''); setError('')
    read().then((r) => { if (live) setAtt(r) }).catch(() => { if (live) setError('Could not read the saved attendance.') })
    return () => { live = false }
  }, [classId, month]) // eslint-disable-line react-hooks/exhaustive-deps

  const cls = data.classes.find((c) => c.id === classId) || null
  const [ipGroup, setIpGroup] = useState('all') // All / IP / Non-IP: the table, preview and download are for these learners
  const classMates = useMemo(() => data.learners.filter((l) => l.classId === classId), [data.learners, classId])
  const learners = useMemo(() => ipSplit(classMates, ipGroup), [classMates, ipGroup])
  const loaded = att.key === key
  const outside = useMemo(() => outsideDays(month, setup), [month, setup]) // before the first day of classes or after the last one
  const offAll = useMemo(() => ({ ...att.off, ...outside }), [att.off, outside])
  const lock = useMemo(() => lockOf(status), [status])
  const table = useMemo(() => (loaded ? attendanceTable({ learners, marks: att.marks, off: offAll, month, name: learnerName, lock, remarks: (l) => statusText(status[l.id]) }) : null), [loaded, learners, att, month, offAll, lock, status])

  const send = (job) => {
    queue.current = queue.current.then(job)
      .catch(() => { setError('Could not save. Check that Katuwang is still running, then try again.'); read().then(setAtt).catch(() => {}) })
  }
  const tap = (learnerId, day) => {
    if (ro || lock(learnerId, day) || Object.hasOwn(outside, day)) return
    const next = nextMark(att.marks[learnerId]?.[day] || '')
    setError(''); setPending('')
    setAtt((a) => {
      const row = { ...(a.marks[learnerId] || {}) }
      if (next) row[day] = next; else delete row[day]
      const marks = { ...a.marks }
      if (Object.keys(row).length) marks[learnerId] = row; else delete marks[learnerId]
      return { ...a, marks }
    })
    send(() => saveMark(classId, learnerId, day, next))
  }
  const marksOn = (day) => Object.values(att.marks).filter((m) => m[day]).length
  const toggleOff = (day) => {
    if (ro || Object.hasOwn(outside, day)) return
    const isOff = Object.hasOwn(att.off, day)
    if (!isOff && marksOn(day) && pending !== day) { setPending(day); return } // the marks of that day would be removed: ask with a second tap
    setPending(''); setError('')
    setAtt((a) => {
      const off = { ...a.off }
      const marks = {}
      if (isOff) delete off[day]; else off[day] = ''
      for (const [id, m] of Object.entries(a.marks)) { const row = { ...m }; if (!isOff) delete row[day]; if (Object.keys(row).length) marks[id] = row }
      return { ...a, off, marks }
    })
    send(() => saveOff(classId, day, !isOff))
  }

  // Excel file of the open class and month: the DepEd SF2 template filled in (src/templates/SF2.xlsx). When the template cannot hold the class
  // (more than 50 learners of one sex, or a learner with no sex set) the plain file of the same look as the class record download is used.
  const download = async () => {
    const meta = { month, year, schoolId: school.schoolId, schoolName: school.schoolName, grade: cls.grade, section: cls.section, teacher: school.teacherName, schoolHead: school.schoolHead }
    let bytes = null
    try {
      const [T, F] = await Promise.all([import('../lib/sf2Template.js'), import('../lib/ecrTemplateFiles.js')])
      bytes = await T.fillSf2(await F.loadTemplate('SF2'), { table, learners, status, meta })
    } catch { /* the plain file below */ }
    if (!bytes) bytes = attendanceXlsx({ table, meta: { classText: classLabel(cls), month, teacher: school.teacherName, year, schoolName: school.schoolName, schoolHead: school.schoolHead } })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    a.download = `${classStem(cls, `SF2 ${monthLabel(month)}`, year)}${ipSuffix(ipGroup)}.xlsx`.replace(/[\\/:*?"<>|]+/g, '-')
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  // After "Go to <month>" in the import pop-up: open that month, then the pop-up again with the same file.
  useEffect(() => {
    if (!carry || !loaded || month !== carry.month) return
    setDialog({ type: 'import', file: carry.file }); setCarry(null)
  }, [carry, loaded, month])
  const applyImport = async (plan) => {
    setError('')
    try { await queue.current; await saveChanges(classId, plan); setAtt(await read()) } catch { setError('Could not save. Check that Katuwang is still running, then try again.'); read().then(setAtt).catch(() => {}) }
    setDialog(null)
  }

  const days = table ? table.days : []
  const noSex = learners.filter((l) => l.sex !== 'M' && l.sex !== 'F').length
  const sum = table?.summary

  return (
    <section className="page wide">
      <PageHeader id="attendance" onGo={onGo} />
      <ReadOnlyNote />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Set up your school first')}.</strong> {tr('It is printed on every answer sheet and report.')}</p>
          <button type="button" className="btn" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}
      {!data.ready ? <div className="card">{error ? <p className="muted">{tr(error)}</p> : <Skeleton lines={4} label={tr('Loading...')} />}</div> : !data.classes.length ? (
        <div className="card empty"><p>{tr('Add a class and its learners first.')}</p><button type="button" className="btn" onClick={() => onGo('class')}>{tr('Go to Classes')}</button></div>
      ) : (
        <div className="card rec-card att-card">
          <IconBtn icon="gear" className="rec-gear" label={tr('Attendance settings')} {...lock2()} onClick={() => setDialog({ type: 'setup' })} />
          <div className="att-bar">
            <label className="field"><span className="field-label">{tr('Class')}</span>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>{data.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select>
            </label>
            <label className="field"><span className="field-label">{tr('Month')}</span>
              <select value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
            </label>
            <IpFilter value={ipGroup} onChange={setIpGroup} list={classMates} />
            <div className="att-actions">
              <button type="button" className="btn secondary" {...lock2({ disabled: !loaded || !learners.length })} onClick={() => setDialog({ type: 'import' })}>{tr('Import')}</button>
              <button type="button" className="btn secondary" disabled={!table || !learners.length} onClick={download}>{tr('Download')}</button>
              <button type="button" className="btn secondary" disabled={!table || !learners.length} onClick={() => setPreview(true)}>{tr('Preview')}</button>
            </div>
          </div>
          {sum && <div className="att-sub"><div className="chips"><span className="chip">{fmt('{n} school days', { n: sum.schoolDays })}</span>{setup.term2 && setup.term2.slice(0, 7) === month && <span className="chip">{fmt('Term 2 starts {d}', { d: dateWords(setup.term2) })}</span>}</div></div>}

          {error && <p className="error" role="alert">{tr(error)}</p>}
          {pending && <p className="att-ask" role="status">{fmt('{n} mark(s) on this day will be removed. Tap the day number again to make it a no-class day.', { n: marksOn(pending) })}</p>}

          {classMates.length && !learners.length ? (
            <p className="muted">{tr('No learners in this group.')}</p>
          ) : !learners.length ? (
            <p className="muted">{tr('This class has no learners yet.')} <button type="button" className="ghost" onClick={() => onGo('class')}>{tr('Go to Classes')}</button></p>
          ) : !table ? <Skeleton lines={5} label={tr('Loading...')} /> : (
            <>
              <div className="table-wrap att-wrap">
                <table className="table att-table">
                  <thead>
                    <tr>
                      <th className="att-name" rowSpan={2}>{tr('Learner')}</th>
                      {days.map((x) => {
                        const off = Object.hasOwn(offAll, x.day)
                        return (
                          <th key={x.day} className={`att-d${off ? ' off' : ''}${x.week % 2 ? ' alt' : ''}`}>
                            <button type="button" className="att-day" disabled={ro || Object.hasOwn(outside, x.day)} aria-pressed={off} title={tr(Object.hasOwn(outside, x.day) ? 'Outside the school year (see the settings).' : off ? 'No class. Tap to make it a school day.' : 'Tap to mark a no-class day.')}
                              aria-label={`${monthLabel(month).split(' ')[0]} ${x.d}${off ? `, ${tr('No class')}` : ''}`} onClick={() => toggleOff(x.day)}>{x.d}</button>
                          </th>
                        )
                      })}
                      <th className="att-tot" rowSpan={2}>{tr('Absent')}</th>
                      <th className="att-tot" rowSpan={2}>{tr('Tardy')}</th>
                    </tr>
                    <tr>{days.map((x) => <th key={x.day} className={`att-wd${Object.hasOwn(offAll, x.day) ? ' off' : ''}${x.week % 2 ? ' alt' : ''}`}>{x.wd}</th>)}</tr>
                  </thead>
                  <tbody>
                    {table.body.map((r, i) => (r.band
                      ? <tr key={i} className="att-band"><td colSpan={days.length + 3}>{r.band}</td></tr>
                      : (
                        <tr key={r.id}>
                          <td className="att-name">
                            <button type="button" className="att-who" title={tr('Transferred or dropped out? Tap to set the status.')} onClick={() => setDialog({ type: 'who', learner: classMates.find((l) => l.id === r.id) })}>
                              {r.cells[1]}{status[r.id] && <small className="att-tag">{statusText(status[r.id]).split(' ')[0]}</small>}
                            </button>
                          </td>
                          {days.map((x, c) => {
                            const off = Object.hasOwn(offAll, x.day) || lock(r.id, x.day)
                            const v = r.cells[2 + c]
                            return (
                              <td key={x.day} className={`att-c${off ? ' off' : ''}${x.week % 2 ? ' alt' : ''}`}>
                                {off ? null : (
                                  <button type="button" className={`att-m${v ? ` ${v}` : ''}`} disabled={ro} aria-label={`${r.cells[1]}, ${x.d}: ${tr(v === 'A' ? 'Absent' : v === 'L' ? 'Late' : 'Present')}`} onClick={() => tap(r.id, x.day)}>{SHOWN[v] || ''}</button>
                                )}
                              </td>
                            )
                          })}
                          <td className="att-tot">{r.cells[2 + days.length]}</td>
                          <td className="att-tot">{r.cells[3 + days.length]}</td>
                        </tr>
                      )))}
                  </tbody>
                </table>
              </div>
              <p className="muted att-legend"><b>A</b> {tr('Absent')} · <b>L</b> {tr('Late')} · {tr('Tap a day to go absent, late, then present again. Tap a day number for a no-class day (holiday, typhoon). Saved as you tap.')}{noSex > 0 && ` ${fmt('{n} learner(s) have no sex set: they are listed under SEX NOT SET and counted in the Total only.', { n: noSex })}`}</p>

              <div className="table-wrap rec-sum att-sum">
                <table className="table">
                  <thead><tr><th>{tr('Summary')}</th><th>{tr('Male')}</th><th>{tr('Female')}</th><th>{tr('Total')}</th></tr></thead>
                  <tbody>{SUMMARY.map(([label, k, suffix]) => <tr key={k}><td>{tr(label)}</td>{sum[k].map((v, i) => <td key={i}>{v}{suffix}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
      {dialog?.type === 'setup' && (
        <AttendanceSetupDialog year={year} initial={setup} onClose={() => setDialog(null)}
          onSave={async (v) => { try { await saveSetup(v); setSetup(v); setDialog(null) } catch { setError('Could not save. Check that Katuwang is still running, then try again.'); setDialog(null) } }} />
      )}
      {dialog?.type === 'import' && cls && loaded && (
        <AttendanceImportDialog classText={classLabel(cls)} month={month} learners={classMates} current={att} outside={outside} lock={lock} initial={dialog.file || null}
          onApply={applyImport} onClose={() => setDialog(null)}
          onSwitch={(m, file) => { setDialog(null); if (!months.includes(m)) { setError('That month is not in this school year.'); return } setCarry({ month: m, file }); setMonth(m) }} />
      )}
      {dialog?.type === 'who' && dialog.learner && (
        <LearnerStatusDialog name={learnerName(dialog.learner)} year={year} initial={status[dialog.learner.id] || null} onClose={() => setDialog(null)}
          onSave={async (v) => { try { setStatus(await saveStatus(status, dialog.learner.id, v)); setDialog(null) } catch { setError('Could not save. Check that Katuwang is still running, then try again.'); setDialog(null) } }} />
      )}
      {preview && table && (
        <PrintPreview title={tr('Print preview')} paper={paperOf(paperId)} onClose={() => setPreview(false)}>
          <AttendancePrint school={school} table={table} meta={attendanceMeta({ classText: classLabel(cls), month, teacher: school.teacherName, year, grade: gradeLabel(cls.grade), section: cls.section })} learners={learners} status={status} />
        </PrintPreview>
      )}
    </section>
  )
}
