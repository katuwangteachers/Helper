import { useCallback, useEffect, useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import Modal from '../components/Modal.jsx'
import ClassDialog from '../components/ClassDialog.jsx'
import LearnerDialog from '../components/LearnerDialog.jsx'
import ImportDialog from '../components/ImportDialog.jsx'
import { Icon } from '../components/Icons.jsx'
import { useTier } from '../components/TierContext.jsx'
import { classesLine } from '../lib/tier.js'
import IconBtn from '../components/IconBtn.jsx'
import { useLang } from '../components/LangContext.jsx'
import { ReadOnlyNote, useLock } from '../components/ReadOnly.jsx'
import { getMeta, setMeta } from '../db/db.js'
import {
  emptyClass, emptyLearner, classLabel, learnerName, sortLearners, classStats, normalizeEthnicity,
} from '../lib/classes.js'
import {
  listClasses, listAllLearners, saveClass, deleteClass, saveLearner, deleteLearner, addLearners,
} from '../lib/classStore.js'

const SEX_TEXT = { M: 'Male', F: 'Female' }

export default function ClassesPage({ school, schoolDone, onGo }) {
  const { t, lang } = useLang()
  const { lock } = useLock()
  const { st: tierSt } = useTier()
  const year = school.schoolYear
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [dlg, setDlg] = useState(null) // {kind:'class'|'learner'|'import'|'del-class'|'del-learner', item}
  const [boysFirst, setBoysFirst] = useState(false)
  const [q, setQ] = useState('')

  const guard = useCallback(async (fn) => {
    try { setError(''); return await fn() } catch (e) { console.warn(e); setError('Could not save. Please try again.') }
  }, [])

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [cl, le, last] = await Promise.all([listClasses(year), listAllLearners(), getMeta('classId')])
        if (!live) return
        setClasses(cl); setLearners(le)
        setSelectedId(cl.some((c) => c.id === last) ? last : cl[0]?.id || '')
      } catch (e) { console.warn(e); if (live) setError('Could not open your saved classes.') }
      if (live) setLoaded(true)
    })()
    return () => { live = false }
  }, [year])

  const select = (id) => { setSelectedId(id); setQ(''); setMeta('classId', id).catch(() => {}) }
  const current = classes.find((c) => c.id === selectedId) || null
  const mine = useMemo(() => learners.filter((l) => l.classId === selectedId), [learners, selectedId])
  const counts = useMemo(() => {
    const m = {}
    for (const l of learners) m[l.classId] = (m[l.classId] || 0) + 1
    return m
  }, [learners])
  const stats = classStats(mine)
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    const list = sortLearners(mine, boysFirst)
    return t ? list.filter((l) => `${learnerName(l)} ${l.lrn}`.toLowerCase().includes(t)) : list
  }, [mine, boysFirst, q])

  // A class and its learners are saved together: if the learners cannot be saved, the new class is taken back out,
  // so nothing half-made is left behind and the same files can be tried again.
  const saveWithLearners = async (cls, rows) => {
    const saved = await saveClass(cls)
    if (!rows.length) return saved
    try { await addLearners(saved.id, rows) } catch (e) {
      if (!cls.id) await deleteClass(saved.id).catch(() => {})
      throw e
    }
    return saved
  }
  const why = (e) => String(e?.message || 'Could not save. Please try again.').replace(/^Database request failed \(\d+\):\s*/, '')
  // Returns { error } when it fails, so the pop-up can show the reason itself (the page behind it is covered).
  const onSaveClass = async (c, rows = []) => {
    try {
      setError('')
      const saved = await saveWithLearners(c, rows)
      setClasses(await listClasses(year)); setLearners(await listAllLearners())
      select(saved.id)
      setDlg(null)
      return {}
    } catch (e) {
      console.warn(e)
      setClasses(await listClasses(year).catch(() => classes))
      return { error: why(e) }
    }
  }
  // Several classes at once, one per file: [{ key, cls, rows }]. Each is saved on its own: the ones that worked stay (and are reported in `done`),
  // the pop-up keeps only the ones that failed, with the reason.
  const onSaveClasses = async (items) => {
    const done = []
    let firstId = '', message = ''
    setError('')
    for (const { key, cls, rows } of items) {
      try { const saved = await saveWithLearners(cls, rows); firstId = firstId || saved.id; done.push(key) } catch (e) { console.warn(e); message = message || why(e) }
    }
    setClasses(await listClasses(year).catch(() => classes)); setLearners(await listAllLearners().catch(() => learners))
    if (firstId) select(firstId)
    if (!message) setDlg(null)
    return { done, error: message }
  }
  const onDeleteClass = () => guard(async () => {
    await deleteClass(current.id)
    const cl = await listClasses(year)
    setClasses(cl); setLearners(await listAllLearners())
    select(cl[0]?.id || '')
    setDlg(null)
  })
  const onSaveLearner = async (l) => {
    const saved = await saveLearner(l)
    setLearners((all) => (all.some((x) => x.id === saved.id) ? all.map((x) => (x.id === saved.id ? saved : x)) : [...all, saved]))
  }
  const onDeleteLearner = () => guard(async () => {
    await deleteLearner(dlg.item.id)
    setLearners((all) => all.filter((x) => x.id !== dlg.item.id))
    setDlg(null)
  })
  // target: { classId } or { newClass: {grade, section, adviser} } (made from the file)
  const onImport = (rows, target = {}) => guard(async () => {
    let id = target.classId || selectedId
    if (target.newClass) {
      const made = await saveClass({ ...emptyClass(year), ...target.newClass })
      setClasses(await listClasses(year))
      id = made.id
    }
    const saved = await addLearners(id, rows)
    setLearners((all) => [...all, ...saved])
    select(id)
    setDlg(null)
  })

  const limitLine = classesLine(tierSt, classes.length)
  if (!loaded) return <section className="page wide"><PageHeader id="class" onGo={onGo} /></section>

  return (
    <section className="page wide">
      <PageHeader id="class" onGo={onGo} />
      <ReadOnlyNote />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{t('Tip:')}</strong> {t('add your school name first, so it is printed on sheets and reports.')}</p>
          <button type="button" className="btn secondary" onClick={() => onGo('school')}>{t('Go to School')}</button>
        </div>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}

      {classes.length === 0 ? (
        <div className="card empty-state">
          <h3>{t('No classes yet')}</h3>
          <p className="muted">{t('Add a class (a grade and section), then type or import its learners.')}</p>
          <div className="actions" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn" {...lock()} onClick={() => setDlg({ kind: 'class', item: emptyClass(year) })}>{t('Add your first class')}</button>
            <button type="button" className="btn secondary" {...lock()} onClick={() => setDlg({ kind: 'import' })}>{t('Import from a file')}</button>
          </div>
        </div>
      ) : (
        <div className="class-layout">
          <aside className="card class-list" aria-label={t('Classes')}>
            <div className="class-list-head">
              <strong>{t('Classes')}</strong>
              {limitLine && <span className={`chip lic-limit${limitLine.full ? ' full' : ''}`} title={t('The Free plan has up to {limit} classes in a school year.').split('{limit}').join(limitLine.limit)}>{t(limitLine.text).split('{used}').join(limitLine.used).split('{limit}').join(limitLine.limit)}</span>}
              <IconBtn sm icon="plus" variant="gold" label={t('Add')} {...lock(limitLine?.full ? { disabled: true, title: t('The Free plan is full. Get Premium to add more classes.') } : undefined)} onClick={() => setDlg({ kind: 'class', item: emptyClass(year) })} />
            </div>
            {classes.map((c) => (
              <button key={c.id} type="button" className="class-item" aria-current={c.id === selectedId ? 'true' : undefined} onClick={() => select(c.id)}>
                <span>{c.locked && <Icon name="lock" size={13} />} {t(classLabel(c))}</span>
                <span className="count">{counts[c.id] || 0}</span>
              </button>
            ))}
          </aside>

          {current && (
            <div className="card roster">
              <div className="roster-head">
                <div>
                  <h3>{t(classLabel(current))}</h3>
                  <p className="muted" style={{ marginTop: 2 }}>{current.adviser ? `${t('Adviser')}: ${current.adviser}` : t('No adviser set')}</p>
                </div>
                <div className="head-actions">
                  <IconBtn icon="edit" variant="gold" label={t('Edit')} {...lock()} onClick={() => setDlg({ kind: 'class', item: current })} />
                  <IconBtn icon="trash" variant="danger" label={t('Delete')} {...lock()} onClick={() => setDlg({ kind: 'del-class' })} />
                </div>
              </div>

              <div className="chips">
                <span className="chip"><b>{stats.total}</b> {t('learners')}</span>
                <span className="chip"><b>{stats.boys}</b> {t('boys')}</span>
                <span className="chip"><b>{stats.girls}</b> {t('girls')}</span>
                {stats.ip > 0 && <span className="chip"><b>{stats.ip}</b> {t('IP')}</span>}
                {stats.nonIp > 0 && <span className="chip"><b>{stats.nonIp}</b> {t('Non-IP')}</span>}
                {stats.noLrn > 0 && <span className="chip dim"><b>{stats.noLrn}</b> {t('without LRN')}</span>}
              </div>

              <div className="toolbar">
                <button type="button" className="btn" {...lock()} onClick={() => setDlg({ kind: 'learner', item: emptyLearner(selectedId) })}><Icon name="plus" size={16} /> {t('Add learner')}</button>
                <button type="button" className="btn secondary" {...lock()} onClick={() => setDlg({ kind: 'import' })}><Icon name="upload" size={16} /> {t('Import list')}</button>
                <label className="search"><Icon name="search" size={16} />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search name or LRN')} aria-label={t('Search learners')} />
                </label>
                <label className="check"><input type="checkbox" checked={boysFirst} onChange={(e) => setBoysFirst(e.target.checked)} /> {t('Boys first, then girls')}</label>
              </div>

              {mine.length === 0 ? (
                <div className="empty-state small">
                  <p className="muted">{t('No learners in this class yet. Add them one by one, or import a list.')}</p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>#</th><th>{t('Name')}</th><th>LRN</th><th>{t('Sex')}</th><th>{t('Ethnicity')}</th><th><span className="sr">{t('Actions')}</span></th></tr></thead>
                    <tbody>
                      {shown.map((l, i) => (
                        <tr key={l.id}>
                          <td className="num">{i + 1}</td>
                          <td>{learnerName(l)}</td>
                          <td className="mono">{l.lrn || <span className="dim">-</span>}</td>
                          <td>{(SEX_TEXT[l.sex] && t(SEX_TEXT[l.sex])) || <span className="dim">-</span>}</td>
                          <td>{normalizeEthnicity(l.ethnicity) || <span className="dim">-</span>}</td>
                          <td className="row-actions">
                           <div className="row-float">
                            <button type="button" className="icon-btn fab" aria-label={`${t('Edit')} ${learnerName(l)}`} {...lock()} onClick={() => setDlg({ kind: 'learner', item: l })}><Icon name="edit" size={16} /></button>
                            <button type="button" className="icon-btn fab danger" aria-label={`${t('Delete')} ${learnerName(l)}`} {...lock()} onClick={() => setDlg({ kind: 'del-learner', item: l })}><Icon name="trash" size={16} /></button>
                           </div>
                          </td>
                        </tr>
                      ))}
                      {shown.length === 0 && <tr><td colSpan={6} className="dim">{t('No learner matches your search.')}</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {dlg?.kind === 'class' && (
        <ClassDialog initial={dlg.item} others={classes} onSave={onSaveClass} onSaveMany={onSaveClasses} onClose={() => setDlg(null)} />
      )}
      {dlg?.kind === 'learner' && (
        <LearnerDialog initial={dlg.item} others={mine} onSave={onSaveLearner} onClose={() => setDlg(null)} />
      )}
      {dlg?.kind === 'import' && (
        <ImportDialog classes={classes} current={current} learners={learners} schoolYear={year} school={school} onImport={onImport} onClose={() => setDlg(null)} />
      )}
      {dlg?.kind === 'del-class' && current && (
        <Modal title={t('Delete this class?')} onClose={() => setDlg(null)}>
          <p><strong>{t(classLabel(current))}</strong> {lang === 'fil' ? `at ang ${mine.length} mag-aaral nito ay aalisin sa device na ito. Hindi ito maibabalik.` : `and its ${mine.length} learner${mine.length === 1 ? '' : 's'} will be removed from this device. This cannot be undone.`}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setDlg(null)}>{t('Cancel')}</button>
            <button type="button" className="btn danger" onClick={onDeleteClass}>{t('Delete class')}</button>
          </div>
        </Modal>
      )}
      {dlg?.kind === 'del-learner' && (
        <Modal title={t('Delete this learner?')} onClose={() => setDlg(null)}>
          <p><strong>{learnerName(dlg.item)}</strong> {t('will be removed from this class.')}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setDlg(null)}>{t('Cancel')}</button>
            <button type="button" className="btn danger" onClick={onDeleteLearner}>{t('Delete')}</button>
          </div>
        </Modal>
      )}
    </section>
  )
}
