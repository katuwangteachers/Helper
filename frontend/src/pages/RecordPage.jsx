import { useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import Modal from '../components/Modal.jsx'
import { useT } from '../components/LangContext.jsx'
import { ReadOnlyNote, useLock } from '../components/ReadOnly.jsx'
import Combobox from '../components/Combobox.jsx'
import EcrSheet from '../components/EcrSheet.jsx'
import EcrPrint from '../components/EcrPrint.jsx'
import PrintPreview from '../components/PrintPreview.jsx'
import DescRecord from '../components/DescRecord.jsx'
import RecordImportDialog from '../components/RecordImportDialog.jsx'
import { ColumnDialog, TestScoreDialog, SetupDialog } from '../components/EcrDialogs.jsx'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listTests } from '../lib/testStore.js'
import { listScores, saveScoreRecord, deleteScoreRecord } from '../lib/scoreStore.js'
import { listRecords, listDescs, saveRecord, deleteRecord, getLast, setLast } from '../lib/ecrStore.js'
import { learnerName, sortLearners, classLabel, gradeLabel } from '../lib/classes.js'
import { subjectOptions, parseMine, mineFor } from '../lib/subjects.js'
import { getMeta } from '../db/db.js'
import { paperOf } from '../lib/sheet.js'
import * as E from '../lib/ecr.js'
import { termTable, finalTable, groupTable, summaryRows, printMeta } from '../lib/ecrSheet.js'
import IconBtn from '../components/IconBtn.jsx'
import { ecrWorkbook } from '../lib/ecrXlsx.js'
import { recordStem as recordStemOf, fileOf } from '../lib/fileNames.js'
import IpFilter from '../components/IpFilter.jsx'
import { ipSplit, ipSuffix } from '../lib/ipFilter.js'
import { writeZip } from '../lib/zip.js'
import './resultsPage.css'
import './recordPage.css'
import Skeleton from '../components/Skeleton.jsx'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const TABS = [...E.ECR_TERMS, 'final']
const tabName = (t) => (t === 'final' ? 'Final grade' : `Term ${t}`)

// The class record (s31), following the DepEd e-class record: one record per class and subject, a sheet per term and
// the final grades. The version (standard, GMRC / Values, SHS, in parts) follows the subject and grade level.
export default function RecordPage({ school, schoolDone, onGo }) {
  const tr = useT()
  const { on: ro, lock } = useLock()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const year = school.schoolYear
  const [data, setData] = useState({ classes: [], learners: [], tests: [], scores: [], mine: {}, ready: false })
  const [classId, setClassId] = useState('')
  const [subject, setSubject] = useState('')
  const [draft, setDraft] = useState('')
  const [saved, setSaved] = useState({ classId: '', map: {}, desc: [] }) // class records of the chosen class, by subject slug
  const [tab, setTab] = useState('1')
  const [dialog, setDialog] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [preview, setPreview] = useState(false)
  const [picked, setPicked] = useState([]) // the sheets chosen for the print preview (ecrprev-s5)
  const [carry, setCarry] = useState(null) // an import file waiting for the class (and subject) it names to open
  const [paperId, setPaperId] = useState('a4')
  const last = useRef({ classId: '', subjects: {} })
  const map = useRef({}) // always the newest records, so quick typing never saves an old copy
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    (async () => {
      const [classes, learners, tests, l, mine, paper] = await Promise.all([listClasses(year), listAllLearners(), listTests(year), getLast(), getMeta('mySubjects', ''), getMeta('reportPaper', 'a4')])
      const scores = (await Promise.all(tests.map((t) => listScores(t.id)))).flat()
      last.current = { classId: l.classId || '', subjects: l.subjects || {} }
      setPaperId(String(paper || 'a4'))
      setData({ classes, learners, tests, scores, mine: parseMine(mine), ready: true })
      setClassId(classes.some((c) => c.id === l.classId) ? l.classId : classes[0]?.id || '')
    })().catch(() => setError('Could not read the saved data.'))
  }, [year])

  const { classes, tests, scores } = data
  const cls = classes.find((c) => c.id === classId) || null
  const classTests = useMemo(() => tests.filter((t) => t.classId === classId), [tests, classId])

  useEffect(() => {
    if (!classId) return undefined
    let live = true
    ;(async () => {
      const [list, descs] = await Promise.all([listRecords(classId), listDescs(classId)])
      if (!live) return
      map.current = Object.fromEntries(list.map((r) => [E.subjectSlug(r.subject), r]))
      const s = last.current.subjects[classId] || list[0]?.subject || descs[0]?.subject || ''
      setSaved({ classId, map: map.current, desc: descs.map((d) => d.subject) }); setSubject(s); setDraft(s); setError(''); setDialog(null)
    })().catch(() => setError('Could not read the saved class records.'))
    return () => { live = false }
  }, [classId, tests])

  const ready = saved.classId === classId
  // The subject that lists the chosen one as a part (for example MAPEH for "PE and Health").
  const parentOf = (name) => Object.values(saved.map).find((r) => (r.parts || []).some((p) => E.subjectSlug(p) === E.subjectSlug(name)))
  const recordFor = (name) => E.cleanRecord(saved.map[E.subjectSlug(name)], { classId, subject: name, grade: cls?.grade, fallbackPreset: parentOf(name) ? (E.isShsGrade(cls?.grade) ? '' : 'skills') : '' })
  const descriptive = !!cls && E.isDescriptiveGrade(cls.grade) // Kindergarten and Grade 1 (s31b): DescRecord
  const rec = useMemo(() => (ready && cls && subject && !descriptive ? recordFor(subject) : null), [saved, classId, subject, cls?.grade, descriptive]) // eslint-disable-line react-hooks/exhaustive-deps
  const grouped = !!rec && rec.parts.length > 1

  // Saved records with nothing typed in them (made by mistake or never used): the teacher can remove these so the real ones stand out.
  const empties = useMemo(() => Object.values(saved.map).filter((r) => E.isEmptyRecord(r)).map((r) => r.subject), [saved])
  const [removing, setRemoving] = useState(false)
  const removeEmpty = async (only) => {
    if (ro) return
    setRemoving(true)
    try {
      await queue.current // a score still being saved must land first, then the records are checked again
      const gone = Object.values(map.current).filter((r) => E.isEmptyRecord(r) && (!only || E.subjectSlug(r.subject) === E.subjectSlug(only))).map((r) => r.subject)
      for (const s of gone) await deleteRecord(classId, s)
      const next = { ...map.current }
      for (const s of gone) delete next[E.subjectSlug(s)]
      map.current = next
      setSaved((cur) => ({ ...cur, map: next }))
      setNote(gone.length === 1 ? '1 empty record removed' : `${gone.length} empty records removed`); setError('')
    } catch { setError('Could not remove the empty records.') }
    setRemoving(false); setDialog(null)
  }

  const [ipGroup, setIpGroup] = useState('all') // All / IP / Non-IP: the record, preview and downloads are for these learners
  const classMates = useMemo(() => sortLearners(data.learners.filter((l) => l.classId === classId), true), [data.learners, classId])
  const learners = useMemo(() => ipSplit(classMates, ipGroup), [classMates, ipGroup])
  const recordStem = (...a) => recordStemOf(...a) + ipSuffix(ipGroup)
  const testsById = useMemo(() => new Map(classTests.map((t) => [t.id, t])), [classTests])
  const scoreBy = useMemo(() => new Map(scores.map((s) => [`${s.testId}|${s.learnerId}`, s])), [scores])

  const tableFor = (term) => {
    const args = { rec, term, learners, testsById, scoreBy, schoolYear: year, name: learnerName }
    if (grouped) return groupTable({ ...args, partRecs: rec.parts.map(recordFor) })
    return term === 'final' ? finalTable(args) : termTable(args)
  }
  const table = useMemo(() => (rec ? tableFor(tab) : null), [rec, tab, learners, testsById, scoreBy]) // eslint-disable-line react-hooks/exhaustive-deps

  const remember = (cid, name) => {
    last.current = { classId: cid, subjects: { ...last.current.subjects, ...(name ? { [cid]: name } : {}) } }
    setLast(last.current).catch(() => {})
  }
  const chooseClass = (id) => { setClassId(id); setTab('1'); remember(id) }
  const chooseSubject = (name) => {
    const s = String(name || '').replace(/\s+/g, ' ').trim()
    const known = saved.map[E.subjectSlug(s)]?.subject || s
    setSubject(known); setDraft(known); setError(''); setNote('')
    if (known) remember(classId, known)
  }

  // Applies a change to the newest copy of the record and saves it.
  const change = (fn) => {
    if (ro) return // an archived year is never saved to
    const slug = E.subjectSlug(subject)
    const current = E.cleanRecord(map.current[slug], { classId, subject, grade: cls.grade, fallbackPreset: rec.preset === 'custom' ? '' : rec.preset })
    const next = fn(current)
    map.current = { ...map.current, [slug]: next }
    setSaved({ classId, map: map.current })
    queue.current = queue.current.then(() => saveRecord(next)).then(() => setNote('Saved on this device'))
      .catch(() => { setNote(''); setError('Could not save. Check that Katuwang is still running, then type the score again.') })
  }

  const saveTestScore = async (r) => {
    if (ro) return
    await saveScoreRecord(r); setData((d) => ({ ...d, scores: [...d.scores.filter((s) => s.id !== r.id), r] })) }
  const removeTestScore = async (id) => {
    if (ro) return
    await deleteScoreRecord(id); setData((d) => ({ ...d, scores: d.scores.filter((s) => s.id !== id) })) }

  const info = () => [
    `${classLabel(cls)} · ${subject} · S.Y. ${year}`,
    `Teacher: ${school.teacherName || '________'}`,
    grouped ? `Average of: ${rec.parts.join(', ')}` : `Weights: ${E.compsOf(rec).map((c, i) => (rec.weights[i] ? `${c.short} ${rec.weights[i]}%` : '')).filter(Boolean).join(', ')}`,
  ]
  const sheetTitle = (t) => `CLASS RECORD: ${t === 'final' ? 'FINAL GRADES' : `TERM ${t}`}`
  const save = (bytes, type, file) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([bytes], { type }))
    a.download = file.replace(/[\\/:*?"<>|]+/g, '-')
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  // The set DepEd templates (by subject type and grade level), one file per term and one for the final grades, in one .zip.
  // Returns false when the templates cannot hold this class (for example learners with no sex set): the plain file is used.
  const downloadTemplates = async () => {
    const [T, F] = await Promise.all([import('../lib/ecrTemplate.js'), import('../lib/ecrTemplateFiles.js')])
    const kind = T.templateFor(rec, cls.grade)
    const info = { region: school.region, division: school.division, schoolId: school.schoolId, school: school.schoolName, year,
      grade: gradeLabel(cls.grade), section: cls.section, teacher: school.teacherName, subject }
    const args = { learners, testsById, scoreBy, schoolYear: year, name: learnerName }
    const files = {}
    // A standard subject with the three terms: one workbook, TERM 1-3 and FINAL linked with formulas (like the DepEd e-class record).
    if (kind.term === 'ECR' && !grouped && rec.termsUsed.length === 3) {
      const tables = Object.fromEntries(['1', '2', '3'].map((t) => [t, termTable({ ...args, rec, term: t })]))
      const one = await T.fillAll(await F.loadTemplate('ECRALL'), { rec, tables, finalTable: tableFor('final'), info, name: learnerName, testsById, columnHps: E.columnHps })
      if (one) { save(one, XLSX_TYPE, fileOf(recordStem(cls, subject, 'All terms', year), '', 'xlsx')); return true }
    }
    // The term files of one record. A subject graded in parts has a set of term files for each part.
    const terms = async (r, subj) => {
      const k = T.templateFor(r, cls.grade).term
      for (const t of r.termsUsed) {
        const out = await T.fillTerm(await F.loadTemplate(k), { kind: k, rec: r, term: t, table: termTable({ ...args, rec: r, term: t }), info: { ...info, subject: subj }, name: learnerName, testsById, columnHps: E.columnHps })
        if (!out) return false
        files[fileOf(recordStem(cls, subj, tabName(t), year), '', 'xlsx')] = out
      }
      return true
    }
    if (grouped) {
      for (const p of rec.parts) if (!(await terms(recordFor(p), p))) return false
    } else if (!(await terms(rec, subject))) return false
    const fin = await T.fillFinal(await F.loadTemplate(kind.final), { kind: kind.final, rec, table: tableFor('final'), info, name: learnerName })
    if (!fin) return false
    files[fileOf(recordStem(cls, subject, 'Final grade', year), '', 'xlsx')] = fin
    save(writeZip(files), 'application/zip', fileOf(recordStem(cls, subject, 'All terms', year), '', 'zip'))
    return true
  }

  const download = async () => {
    try { if (await downloadTemplates()) return } catch { /* the plain file below */ }
    const wanted = TABS.filter((t) => t === 'final' || rec.termsUsed.includes(t))
    const sheets = wanted.map((t) => ({ name: tabName(t), title: sheetTitle(t), lines: [school.schoolName || '', ...info()], table: tableFor(t), sign: ['I certify that this is a true and correct report.', '', `${school.teacherName || '______________________'} (Teacher)`, '', 'Attested by:', '', '______________________ (School head)'] }))
    save(ecrWorkbook(sheets), XLSX_TYPE, fileOf(recordStem(cls, subject, 'All terms', year), '', 'xlsx'))
  }

  const options = useMemo(() => {
    if (!cls) return []
    // Only the class's own records are listed: one with data, or a saved record that is still empty (can be removed).
    // Tests do not add subjects here; the class record is what points at a test (a column linked to it), not the other way round.
    const recs = Object.values(saved.map)
    const withData = [...recs.filter((r) => !E.isEmptyRecord(r)).flatMap((r) => [r.subject, ...(r.parts || [])]), ...(saved.desc || [])]
    const empty = recs.filter((r) => E.isEmptyRecord(r)).map((r) => r.subject)
    const seen = new Set()
    const take = (list, group, extra) => list.filter((s) => { const k = E.subjectSlug(s); if (seen.has(k)) return false; seen.add(k); return true })
      .map((s) => ({ id: `own-${E.subjectSlug(s)}`, label: s, group: tr(group), ...extra }))
    const first = [...take(withData, 'In this class'), ...take(empty, 'Empty records', { removable: true })]
    return [...first, ...subjectOptions(cls.grade, mineFor(data.mine, cls.grade)).filter((o) => !seen.has(E.subjectSlug(o.label)))]
  }, [cls, saved, data.mine, tr])

  // After "Go to <class>" in the import pop-up: open that class and subject, then the pop-up again with the same file.
  useEffect(() => {
    if (!carry || !ready || classId !== carry.classId) return
    if (carry.subject && E.subjectSlug(carry.subject) !== E.subjectSlug(subject)) { chooseSubject(carry.subject); return }
    if (rec) setDialog({ type: 'import', file: carry.file })
    setCarry(null)
  }, [carry, ready, classId, subject, rec]) // eslint-disable-line react-hooks/exhaustive-deps

  const isTerm = tab !== 'final'
  const runs = rec && (!isTerm || rec.termsUsed.includes(tab))
  const free = rec && isTerm && !grouped ? E.freeTests(rec, tab, classTests) : []
  const missing = rec && isTerm && !grouped ? E.missingParts(rec, tab, testsById) : []
  const dialogCol = dialog?.type === 'column' && rec ? rec.terms[tab].cols[dialog.comp.key][dialog.i] : null
  const parent = rec ? parentOf(subject) : null
  const canExport = rec && learners.length > 0
  const paper = paperOf(paperId)
  const available = rec ? TABS.filter((t) => t === 'final' || rec.termsUsed.includes(t)) : [] // sheets the preview can show (ecrprev-s5)
  const sheets = available.filter((t) => picked.includes(t))
  const togglePick = (t) => setPicked((cur) => { const next = cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]; return next.length ? next : cur }) // at least one stays chosen

  const place = () => {
    const out = E.placeTests(rec, tab, classTests)
    change(() => out.rec)
    setError(out.left ? `${out.left} test(s) found no empty column. Tap a column to choose the test yourself.` : '')
  }

  return (
    <section className="page wide">
      <PageHeader id="report-record" onGo={onGo} aside={note ? <span className="chip">{tr(note)}</span> : null} />
      <ReadOnlyNote />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Set up your school first')}.</strong> {tr('It is printed on every answer sheet and report.')}</p>
          <button type="button" className="btn" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}
      {!data.ready ? <div className="card">{error ? <p className="muted">{tr(error)}</p> : <Skeleton lines={4} label={tr('Loading...')} />}</div> : !classes.length ? (
        <div className="card empty"><p>{tr('Add a class and its learners first.')}</p><button type="button" className="btn" onClick={() => onGo('class')}>{tr('Go to Classes')}</button></div>
      ) : (
        <div className="card rec-card">
          {rec && !descriptive && <IconBtn icon="gear" className="rec-gear" label={tr('Setup and weights')} {...lock()} onClick={() => setDialog({ type: 'setup' })} />}
          <div className="rec-bar">
            <label className="field"><span className="field-label">{tr('Class')}</span>
              <select value={classId} onChange={(e) => chooseClass(e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select>
            </label>
            <IpFilter value={ipGroup} onChange={setIpGroup} list={classMates} />
            {(
              <div className="field rec-subject" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && E.subjectSlug(draft) !== E.subjectSlug(subject) && draft.trim()) chooseSubject(draft) }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.defaultPrevented) chooseSubject(draft) }}>
                <label className="field-label" htmlFor="rec-subject">{tr('Subject')}</label>
                <Combobox key={classId} id="rec-subject" value={subject} allowFree limit={150} placeholder={tr(descriptive ? 'Choose or type a learning area' : 'Choose or type a subject')} options={options}
                  onText={setDraft} onPick={(o) => chooseSubject(o.label)} removeLabel={tr('Remove empty record')} onRemove={ro ? undefined : (o) => setDialog({ type: 'clean', only: o.label })} onClear={() => { setSubject(''); setDraft('') }} />
              </div>
            )}
            {!descriptive && empties.length > 0 && (
              <button type="button" className="btn secondary" {...lock()} onClick={() => setDialog({ type: 'clean' })}>{fmt('Remove empty records ({n})', { n: empties.length })}</button>
            )}
            {rec && !descriptive && (
              <div className="rec-actions">
                <button type="button" className="btn secondary" {...lock({ disabled: !learners.length })} onClick={() => setDialog({ type: 'import' })}>{tr('Import')}</button>
                <button type="button" className="btn secondary" disabled={!canExport} onClick={download}>{tr('Download')}</button>
                <button type="button" className="btn secondary" disabled={!canExport || !runs} onClick={() => { setPicked([tab]); setPreview(true) }}>{tr('Preview')}</button>
              </div>
            )}
          </div>

          {descriptive ? (
            !subject ? <p className="muted">{tr('Choose a learning area. Kindergarten and Grade 1 are graded with levels, not numbers. Each learning area of a class has its own record.')}</p>
              : <DescRecord key={`${classId}-${subject}`} school={school} cls={cls} subject={subject} year={year} paperId={paperId}
                  learners={learners} />
          ) : !rec ? (
            <p className="muted">{tr('Choose a subject. Each subject of a class has its own record.')}</p>
          ) : classMates.length && !learners.length ? (
            <p className="muted">{tr('No learners in this group.')}</p>
          ) : !learners.length ? (
            <p className="muted">{tr('This class has no learners yet.')} <button type="button" className="ghost" onClick={() => onGo('class')}>{tr('Go to Classes')}</button></p>
          ) : (
            <>
              <div className="rec-tabs">
                <div className="seg" role="group" aria-label={tr('Sheet')}>
                  {TABS.map((t) => <button type="button" key={t} className={tab === t ? 'on' : ''} aria-pressed={tab === t} onClick={() => { setTab(t); setError('') }}>{tr(tabName(t))}</button>)}
                </div>
                <div className="chips">
                  {grouped ? <span className="chip">{fmt('Average of {n} parts', { n: rec.parts.length })}</span> : E.compsOf(rec).map((c, i) => (rec.weights[i] ? <span className="chip" key={c.key}>{c.short} <b>{rec.weights[i]}%</b></span> : null))}
                  {parent && <button type="button" className="chip rec-back" onClick={() => chooseSubject(parent.subject)}>{fmt('Part of {s}: open it', { s: parent.subject })}</button>}
                </div>
              </div>
              {grouped && (
                <div className="rec-parts">
                  <span className="muted">{tr('Type scores in each part:')}</span>
                  {rec.parts.map((p) => <button type="button" className="ghost" key={p} onClick={() => chooseSubject(p)}>{p}</button>)}
                </div>
              )}
              {E.isShsGrade(cls.grade) && cls.grade === '12' && <p className="muted">{tr('Grade 12 classes not under the Strengthened SHS curriculum use other weights. Check Setup and weights.')}</p>}
              {error && <p className="error" role="alert">{tr(error)}</p>}
              {!runs ? <p className="muted">{fmt('This subject does not run in Term {n}. Change it in Setup and weights.', { n: tab })}</p> : (
                <>
                  {free.length > 0 && (
                    <div className="rec-free">
                      <span>{free.length === 1 ? tr('1 test of this term is not in the record yet.') : fmt('{n} tests of this term are not in the record yet.', { n: free.length })}</span>
                      <button type="button" className="btn secondary" {...lock()} onClick={place}>{tr('Add to empty columns')}</button>
                    </div>
                  )}
                  {missing.length > 0 && <p className="muted">{fmt('No grade yet for part of the sheet: set a highest possible score for {list}. Tap a + under the column number.', { list: missing.join('; ') })}</p>}
                  {isTerm && !grouped ? (
                    <EcrSheet key={`${classId}-${subject}-${tab}`} rec={rec} term={tab} table={table} testsById={testsById}
                      onColumn={(comp, i) => setDialog({ type: 'column', comp, i })}
                      onScore={(id, key, text) => change((r) => E.setScore(r, tab, id, key, text))}
                      onPaste={(list, skipped) => {
                        change((r) => list.reduce((out, c) => E.setScore(out, tab, c.id, c.key, c.text), r))
                        setError(skipped ? `${skipped} pasted value(s) were not used (not a number, above the highest possible score, or no column there).` : '')
                      }}
                      onTestScore={(learner, test) => setDialog({ type: 'test', learner, test })}
                      onError={setError} />
                  ) : <ReadOnly table={table} onRemark={tab === 'final' ? (id, text) => change((r) => E.setRemark(r, id, text)) : null} />}
                  <Summary summary={table.summary} />
                  {isTerm && !grouped && <p className="muted">{tr('Type in a box and press Enter to go down. A column copied from Excel can be pasted. A blank counts as 0 once the learner has a score in that part; absent counts as 0, excused is left out.')} {tr(E.isZeroBased(year) ? 'No transmutation from SY 2027-2028 (lowest grade 60).' : 'Term grade uses the adjusted transmutation table for SY 2026-2027.')}</p>}
                </>
              )}
            </>
          )}
        </div>
      )}
      {dialogCol && (
        <ColumnDialog comp={dialog.comp} index={dialog.i} col={dialogCol} tests={classTests}
          taken={new Set(E.compsOf(rec).flatMap((c) => rec.terms[tab].cols[c.key].map((x) => x.testId)).filter(Boolean))}
          hasScores={Object.values(rec.terms[tab].scores).some((s) => s[`${dialog.comp.key}${dialog.i}`] !== undefined)}
          onSave={(v) => { const out = E.setColumn(rec, tab, dialog.comp.key, dialog.i, v); if (out.error) return out.error; change((r) => E.setColumn(r, tab, dialog.comp.key, dialog.i, v).rec || r); return '' }}
          onClear={() => change((r) => E.clearColumn(r, tab, dialog.comp.key, dialog.i))}
          onClose={() => setDialog(null)} />
      )}
      {dialog?.type === 'clean' && (
        <Modal title={tr('Remove empty records')} onClose={() => !removing && setDialog(null)}>
          <p>{tr('These class records have no scores, no columns set up and no remarks. Removing them does not touch any learner, test or record that has data.')}</p>
          <ul>{(dialog.only ? [dialog.only] : empties).map((s) => <li key={s}>{s}</li>)}</ul>
          <div className="year-actions">
            <button type="button" className="btn secondary" disabled={removing} onClick={() => setDialog(null)}>{tr('Cancel')}</button>
            <button type="button" className="btn" disabled={removing} onClick={() => removeEmpty(dialog.only)}>{tr('Remove')}</button>
          </div>
        </Modal>
      )}
      {dialog?.type === 'test' && <TestScoreDialog learner={dialog.learner} test={dialog.test} saved={scores.find((s) => s.id === `sc_${dialog.test.id}_${dialog.learner.id}`) || null} onSave={saveTestScore} onRemove={removeTestScore} onClose={() => setDialog(null)} />}
      {dialog?.type === 'import' && rec && (
        <RecordImportDialog classes={classes} cls={cls} subject={subject} rec={rec} learners={classMates} year={year} initial={dialog.file || null}
          onApply={(next, terms) => { change(() => next); setTab(terms[0] || tab); setError(''); setDialog(null) }}
          onSwitch={(id, name, file) => { setCarry({ classId: id, subject: name, file }); setDialog(null); chooseClass(id) }}
          onClose={() => setDialog(null)} />
      )}
      {dialog?.type === 'setup' && rec && (
        <SetupDialog rec={rec} grade={cls.grade} onClose={() => setDialog(null)}
          onSave={(v) => change((r) => E.cleanRecord({ ...r, ...v }, { classId, subject, grade: cls.grade }))} />
      )}
      {preview && canExport && rec && (
        <PrintPreview title={tr('Print preview')} paper={paper} onClose={() => setPreview(false)} version={sheets.join(',')}
          bar={(
            <div className="seg pp-pick" role="group" aria-label={tr('Sheets to print')}>
              {available.map((t) => <button type="button" key={t} className={sheets.includes(t) ? 'on' : ''} aria-pressed={sheets.includes(t)} onClick={() => togglePick(t)}>{tr(tabName(t))}</button>)}
              <button type="button" className={sheets.length === available.length ? 'on' : ''} aria-pressed={sheets.length === available.length} onClick={() => setPicked(available)}>{tr('All sheets')}</button>
            </div>
          )}>
          <div className="ecr-multi">
            {sheets.map((t) => <EcrPrint key={t} school={school} table={tableFor(t)} meta={printMeta({ grade: cls.grade, classText: classLabel(cls), subject, year, teacher: school.teacherName, tab: t, parts: grouped ? rec.parts : [] })} />)}
          </div>
        </PrintPreview>
      )}
    </section>
  )
}

// Final grades, and the sheets of a subject graded in parts. On the final sheet the Remarks column can be typed in.
function ReadOnly({ table, onRemark }) {
  const tr = useT()
  const { on: ro, lock } = useLock()
  const last = table.head[0].length - 2 // index of the last shown column (the head has "No." first, which is not shown)
  const hasRemarks = !!onRemark && table.head[0][last + 1]?.t === 'Remarks'
  const autoOf = new Map(table.rows.map((r) => [r.learner.id, r.auto]))
  // Final Grade and Descriptor are short, so they stay narrow and leave the room to Remarks.
  const cls = (h, c) => {
    if (c === 0) return 'ecr-name'
    if (hasRemarks && c === last) return 'ecr-remarks'
    if (h === 'Final Grade' || h === 'Descriptor') return 'ecr-slim'
    return ''
  }
  const heads = table.head[0].slice(1)
  return (
    <div className="table-wrap ecr-wrap">
      <table className="table ecr-table">
        <thead>{table.head.map((row, i) => <tr key={i}>{row.slice(1).map((h, c) => <th key={c} className={cls(h.t, c)}>{h.t}</th>)}</tr>)}</thead>
        <tbody>
          {table.body.map((r, i) => (r.band
            ? <tr key={i} className="ecr-band"><td className="ecr-name">{r.band}</td><td colSpan={r.width - 2} /></tr>
            : <tr key={i}>{r.cells.slice(1).map((v, c) => (hasRemarks && c === last
              ? <td key={c} className="ecr-remarks"><RemarkBox id={r.id} value={v} auto={autoOf.get(r.id) || ''} label={`${r.cells[1]}, ${tr('Remarks')}`} ro={ro} title={lock().title} onSave={onRemark} /></td>
              : <td key={c} className={cls(heads[c].t, c)}>{v}</td>))}</tr>))}
        </tbody>
      </table>
    </div>
  )
}

// A remark you can type. Empty brings back the automatic one (Passed / Did not meet 75). Saves when you leave the box; Enter goes down.
function RemarkBox({ id, value, auto, label, ro, title, onSave }) {
  const [text, setText] = useState(value)
  useEffect(() => { setText(value) }, [value])
  const commit = () => {
    if (ro) return
    const t = text.replace(/\s+/g, ' ').trim()
    if (t === value) return
    onSave(id, t === auto ? '' : t) // the automatic words are not stored as a typed remark
  }
  return (
    <input className="ecr-remark-in" autoComplete="off" maxLength={80} aria-label={label} value={text} readOnly={ro} title={title}
      onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit(); e.preventDefault()
          const rows = [...e.target.closest('table').querySelectorAll('input.ecr-remark-in')]
          rows[rows.indexOf(e.target) + 1]?.focus()
        } else if (e.key === 'Escape') setText(value)
      }} />
  )
}

function Summary({ summary }) {
  const [head, ...rows] = summaryRows(summary)
  return (
    <div className="table-wrap rec-sum">
      <table className="table">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
