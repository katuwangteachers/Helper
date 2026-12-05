import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '../components/LangContext.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { ReadOnlyNote, useLock } from '../components/ReadOnly.jsx'
import Modal from '../components/Modal.jsx'
import KeyEditor from '../components/KeyEditor.jsx'
import SetsCard from '../components/SetsCard.jsx'
import CompetencyEditor from '../components/CompetencyEditor.jsx'
import PartsEditor from '../components/PartsEditor.jsx'
import ImportSheetDialog from '../components/ImportSheetDialog.jsx'
import { customStale, sheetSummary, kindLabel } from '../lib/importSheet.js'
import IconBtn from '../components/IconBtn.jsx'
import SetupRow from '../components/SetupRow.jsx'
import TemplatesDialog from '../components/TemplatesDialog.jsx'
import { getCurrentTest, setCurrentTest } from '../lib/currentTest.js'
import { useFlow } from '../lib/flow.js'
import TosCard from '../components/TosCard.jsx'
import { testStem, testLabel } from '../lib/fileNames.js'
import Combobox from '../components/Combobox.jsx'
import { getMeta } from '../db/db.js'
import { subjectOptions, parseMine, mineFor } from '../lib/subjects.js'
import { listClasses } from '../lib/classStore.js'
import { classLabel } from '../lib/classes.js'
import { TERMS } from '../lib/school.js'
import { listTests, saveTest, deleteTest, getLastTerm, setLastTerm, getBank, saveBank, mergeIntoBank, getTemplates, saveTemplates } from '../lib/testStore.js'
import { testFromTemplate } from '../lib/testTemplates.js'
import {
  fitKey, remapKey, emptyTest, emptyPart, cleanTest,
  totalItems, totalPoints, keyStatus, setCountOf, competencyCoverage, partRanges, partSummary, testError, testName, romanOf, emptyCompetency } from '../lib/tests.js'
import './testBuilder.css'

const SAVE_TEXT = { idle: '', saving: 'Saving...', saved: 'Saved on this device', error: 'Could not save. Try again.' }

// Quick Test: pick a class, name the test, add parts. Answer key and competencies are optional.
export default function TestPage({ school, schoolDone, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const { on: ro, lock } = useLock()
  const year = school.schoolYear
  const [loaded, setLoaded] = useState(false)
  const [classes, setClasses] = useState([])
  const [tests, setTests] = useState([])
  const [t, setT] = useState(null) // the test being edited
  const [lastTerm, setLast] = useState('1')
  const [bank, setBank] = useState([])
  const [mine, setMine] = useState({})
  const [templates, setTemplates] = useState([])
  const bankRef = useRef([])
  const [saveState, setSaveState] = useState('idle')
  const [dlg, setDlg] = useState(null)
  const ref = useRef(null)
  const timer = useRef(null)
  const dirty = useRef(false)

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const cur = ref.current
    if (!dirty.current || !cur || testError(cur)) return
    dirty.current = false
    setSaveState('saving')
    try {
      const saved = await saveTest(cur)
      if (ref.current && !ref.current.id) ref.current = { ...ref.current, id: saved.id }
      setT((x) => (x && !x.id ? { ...x, id: saved.id } : x))
      setTests((all) => (all.some((a) => a.id === saved.id) ? all.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...all]))
      const nb = mergeIntoBank(bankRef.current, saved.competencies || [])
      if (nb.length !== bankRef.current.length) { bankRef.current = nb; setBank(nb); saveBank(nb).catch(() => {}) }
      setSaveState('saved')
    } catch { dirty.current = true; setSaveState('error') }
  }, [])

  useEffect(() => {
    (async () => {
      const [cl, ts, lt, bk, tp, last] = await Promise.all([listClasses(year), listTests(year), getLastTerm(), getBank(), getTemplates().catch(() => []), getCurrentTest()])
      setTemplates(tp); setClasses(cl); setTests(ts); setLast(lt); bankRef.current = bk; setBank(bk)
      getMeta('mySubjects').then((v) => setMine(parseMine(v))).catch(() => {})
      const first = ts.find((x) => x.id === last) || ts[0] || null
      ref.current = first; setT(first)
      setLoaded(true)
    })()
    return () => { flush() }
  }, [year, flush])

  const change = (patch) => {
    if (ro) return // an archived year is never saved to
    let merged = { ...ref.current, ...patch }
    if (patch.parts) merged = remapKey(ref.current, merged)
    const next = { ...merged, ...fitKey(merged) } // keep the key the size of the test
    ref.current = next; setT(next)
    dirty.current = true; setSaveState('saving')
    clearTimeout(timer.current); timer.current = setTimeout(flush, 500)
    if (patch.term) { setLast(patch.term); setLastTerm(patch.term).catch(() => {}) }
  }
  useEffect(() => { if (t?.id) setCurrentTest(t.id) }, [t?.id]) // every step remembers the same test
  const flow = useFlow(t)
  const open = async (id) => {
    await flush()
    const found = tests.find((x) => x.id === id) || null
    ref.current = found; setT(found); setSaveState('idle')
  }
  // Starts a test from nothing, from a copy of `from`, or from a saved template. The test is saved as soon as it can be.
  const begin = async (make) => {
    if (ro) return
    await flush()
    const base = make()
    ref.current = base; setT(base)
    dirty.current = true
    if (!testError(base)) { await flush() } else setSaveState('idle')
  }
  const startNew = (from) => begin(() => {
    if (!from) return emptyTest(t?.classId || classes[0]?.id || '', year, lastTerm)
    const ids = new Map(from.parts.map((p) => [p.id, emptyPart().id]))
    const orders = Object.fromEntries(Object.entries(from.setOrders || {}).map(([L, o]) => [L, Object.fromEntries(Object.entries(o).filter(([id]) => ids.has(id)).map(([id, v]) => [ids.get(id), v]))]))
    return { ...cleanTest(from), id: '', title: `${testName(from)} (copy)`, parts: from.parts.map((p) => ({ ...p, id: ids.get(p.id) })), setOrders: orders, competencies: (from.competencies || []).map((c) => ({ ...c, id: emptyCompetency().id })) }
  })
  const useTemplate = async (tpl) => {
    setDlg(null)
    await begin(() => testFromTemplate(tpl, t?.classId || classes[0]?.id || '', year, lastTerm))
  }
  const keepTemplates = async (list) => { await saveTemplates(list); setTemplates(list) }
  const onDelete = async () => {
    if (ro) return
    const id = t.id
    if (id) await deleteTest(id)
    dirty.current = false
    const rest = tests.filter((x) => x.id !== id)
    setTests(rest); ref.current = rest[0] || null; setT(rest[0] || null); setDlg(null); setSaveState('idle')
  }

  if (!loaded) return <section className="page wide"><PageHeader id="test" onGo={onGo} /></section>

  const err = t ? testError(t) : ''
  const ranges = t ? partRanges(t) : []
  const items = t ? totalItems(t) : 0
  const covr = t ? competencyCoverage(t) : { competencies: 0 }
  const keySt = t ? keyStatus(t) : { set: 0, needed: 0 }

  return (
    <section className="page wide">
      <PageHeader id="test" onGo={onGo} hints={flow.hints} />
      <ReadOnlyNote />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Tip:')}</strong> {tr('add your school name first, so it is printed on the answer sheets.')}</p>
          <button type="button" className="btn secondary" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}
      {classes.length === 0 ? (
        <div className="card banner">
          <p><strong>{tr('Add a class first.')}</strong> {tr('A test belongs to a class, so the sheets can list its learners.')}</p>
          <button type="button" className="btn" onClick={() => onGo('class')}>{tr('Go to Classes')}</button>
        </div>
      ) : (
        <>
          <div className="card test-pick">
            <label className="field">
              <span className="field-label">{tr('Test')}</span>
              <select value={t?.id || ''} onChange={(e) => open(e.target.value)} disabled={!tests.length}>
                {!tests.length && <option value="">{tr('No tests yet')}</option>}
                {tests.map((x) => <option key={x.id} value={x.id}>{testLabel(classes, x, year)}</option>)}
              </select>
            </label>
            <div className="test-pick-actions">
              <IconBtn icon="plus" variant="gold" label={tr('New test')} {...lock()} onClick={() => startNew()} />
              {t && <IconBtn icon="copy" label={tr('Duplicate')} {...lock()} onClick={() => startNew(t)} />}
              {t && <IconBtn icon="trash" variant="danger" label={tr('Delete')} {...lock()} onClick={() => setDlg('delete')} />}
              <IconBtn icon="template" label={tr('Templates')} badge={templates.length} onClick={() => setDlg('templates')} />
            </div>
          </div>

          {!t ? (
            <div className="card empty"><p>{tr('No test yet. Choose New test to start. A title is optional: this is a Quick Test.')}</p>
              {templates.length > 0 && <p className="muted">{tr('Or start from one of your templates.')}</p>}</div>
          ) : (
            <div className="card">
              <fieldset className="ro-fields" disabled={ro}>
              <div className="grid2">
                <label className="field"><span className="field-label">{tr('Title (optional)')}</span>
                  <input value={t.title} onChange={(e) => change({ title: e.target.value })} placeholder={tr('Example: Quiz 1, Fractions')} autoComplete="off" />
                </label>
                <label className="field"><span className="field-label">{tr('Subject (optional)')}</span>
                  <Combobox id={`test-subject-${t.classId || 'x'}`} value={t.subject} allowFree limit={150} placeholder={tr('Example: Mathematics')}
                    options={subjectOptions(classes.find((c) => c.id === t.classId)?.grade, mineFor(mine, classes.find((c) => c.id === t.classId)?.grade))}
                    onText={(v) => change({ subject: v })} onPick={(o) => change({ subject: o.label })} onClear={() => change({ subject: '' })} />
                </label>
                <label className="field"><span className="field-label">{tr('Class')} <b>*</b></span>
                  <select value={t.classId} onChange={(e) => change({ classId: e.target.value })}>
                    {!t.classId && <option value="">{tr('Choose...')}</option>}
                    {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}
                  </select>
                </label>
                <label className="field"><span className="field-label">{tr('Term')}</span>
                  <select value={t.term} onChange={(e) => change({ term: e.target.value })}>
                    {TERMS.map((x) => <option key={x.value} value={x.value}>{tr(x.en)}</option>)}
                  </select>
                </label>
              </div>

              <TosCard test={t} info={{ classLabel: classes.find((c) => c.id === t.classId) ? classLabel(classes.find((c) => c.id === t.classId)) : '', schoolYear: year, stem: testStem(t, classes.find((c) => c.id === t.classId), year) }} onChange={change} />

              <h3 className="parts-h">{tr('Test setup')}</h3>
              <SetupRow title={tr('Parts')} status={`${items} ${tr(items === 1 ? 'item' : 'items')} · ${totalPoints(t)} ${tr('points')}`} icon="edit" action="Edit parts" onOpen={() => setDlg('parts')}
                lines={t.parts.map((p, i) => `${tr('Part')} ${romanOf(i)} · ${tr('Items')} ${ranges[i]?.text} · ${tr(partSummary(p))}`)} />
              <SetupRow title={tr('Answer key')} optional={tr('optional, you can add it later')} status={`${keySt.set} ${tr('of')} ${keySt.needed} ${tr('set')}`} icon={keySt.set ? 'edit' : 'plus'} action={keySt.set ? 'Edit key' : 'Add key'} onOpen={() => setDlg('key')} />
              <SetupRow title={tr('Sets')} optional={tr('optional, A to D')} status={setCountOf(t) === 1 ? tr('1 set') : `${setCountOf(t)} ${tr('sets')}`} icon="edit" action="Change sets" onOpen={() => setDlg('sets')} />
              <SetupRow title={tr('Answer sheet')} optional={tr('optional, use a sheet from another app')} status={t.customSheet ? `${tr('Imported')}: ${t.customSheet.name || ''}${customStale(t) ? ` · ${tr('needs importing again')}` : ''}` : tr('Katuwang sheet')} lines={t.customSheet ? [`${tr('Items on the sheet')}: ${sheetSummary(t.customSheet).items} · ${tr('Choices per item')}: ${sheetSummary(t.customSheet).choices} · ${tr(kindLabel(t.customSheet))}`] : undefined} icon={t.customSheet ? 'edit' : 'plus'} action={t.customSheet ? 'View or change sheet' : 'Import sheet'} onOpen={() => setDlg('sheet')} />
              <SetupRow title={tr('Competencies')} optional={tr('optional, you can add them later')} status={`${covr.tagged || 0} ${tr('of')} ${items} ${tr('items tagged')}`} icon={covr.competencies ? 'edit' : 'plus'} action={covr.competencies ? 'Edit competencies' : 'Add competencies'} onOpen={() => setDlg('comp')} />

              <div className="chips">
                <span className="chip"><b>{items}</b> {tr(items === 1 ? 'item' : 'items')}</span>
                <span className="chip"><b>{totalPoints(t)}</b> {tr('points')}</span>
                <span className="chip">{tr('Key')}: <b>{keySt.set}</b> {tr('of')} {keySt.needed}</span>
                <span className="chip">{tr('Competencies')}: <b>{covr.competencies}</b></span>
                {setCountOf(t) > 1 && <span className="chip">{tr('Sets')}: <b>{setCountOf(t)}</b></span>}
              </div>
              </fieldset>
              {err && <p className="error" role="alert">{tr(err)}</p>}
              <p className="muted save-note" role="status">{tr(SAVE_TEXT[saveState])}</p>
              {flow.items > 0 && flow.key.set < flow.key.needed && <p className="muted">{fmt('Answer key: {a} of {b} set. You can print now. Set it before checking the papers.', { a: flow.key.set, b: flow.key.needed })}</p>}
              <div className="actions">
                <button type="button" className="btn secondary" onClick={() => onGo('class')}>{tr('Back: Classes')}</button>
                <button type="button" className="btn" disabled={!!err} onClick={async () => { await flush(); onGo('print') }}>{tr('Next: Print')}</button>
              </div>
            </div>
          )}
        </>
      )}

      {dlg === 'sheet' && t && (
        <Modal title={tr('Answer sheet from another app')} onClose={() => setDlg(null)} wide className="xwide">
          <ImportSheetDialog test={t} onChange={change} onClose={() => setDlg(null)} />
        </Modal>
      )}
      {dlg === 'parts' && t && (
        <Modal title={tr('Parts of the test')} onClose={() => setDlg(null)} wide>
          <PartsEditor test={t} onChange={change} />
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setDlg(null)}>{tr('Done')}</button></div>
        </Modal>
      )}
      {dlg === 'key' && t && (
        <Modal title={tr('Answer key')} onClose={() => setDlg(null)} wide className="xwide">
          <KeyEditor test={t} onChange={change} />
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setDlg(null)}>{tr('Done')}</button></div>
        </Modal>
      )}
      {dlg === 'sets' && t && (
        <Modal title={tr('Sets')} onClose={() => setDlg(null)} wide>
          <SetsCard test={t} onChange={change} />
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setDlg(null)}>{tr('Done')}</button></div>
        </Modal>
      )}
      {dlg === 'comp' && t && (
        <Modal title={tr('Competencies')} onClose={() => setDlg(null)} wide className="xwide">
          <CompetencyEditor test={t} bank={bank} onChange={change}
            onBank={(nb) => { bankRef.current = nb; setBank(nb); saveBank(nb).catch(() => {}) }} />
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setDlg(null)}>{tr('Done')}</button></div>
        </Modal>
      )}
      {dlg === 'templates' && (
        <TemplatesDialog test={t} stem={t ? testStem(t, classes.find((c) => c.id === t.classId), year) : ''} canUse={!ro} templates={templates} onSave={keepTemplates} onUse={useTemplate} onClose={() => setDlg(null)} />
      )}
      {dlg === 'delete' && t && (
        <Modal title={tr('Delete this test?')} onClose={() => setDlg(null)}>
          <p><strong>{tr(testName(t))}</strong> {tr('will be removed from this device. Its answer key, competencies and any scores go with it. This cannot be undone.')}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setDlg(null)}>{tr('Cancel')}</button>
            <button type="button" className="btn danger" onClick={onDelete}>{tr('Delete test')}</button>
          </div>
        </Modal>
      )}
    </section>
  )
}
