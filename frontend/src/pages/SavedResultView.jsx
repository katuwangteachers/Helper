import { useEffect, useMemo, useState } from 'react'
import { useT } from '../components/LangContext.jsx'
import { Icon } from '../components/Icons.jsx'
import IconBtn from '../components/IconBtn.jsx'
import PackageBody from '../components/PackageBody.jsx'
import SavedBuilderView from '../components/SavedBuilderView.jsx'
import { listTests } from '../lib/testStore.js'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listScores, listPics } from '../lib/scoreStore.js'
import { renderPicBytes } from '../lib/sheetPics.js'
import { checkedRows, addCheckedSheets, checkedImagesZip, checkedZipName } from '../lib/checkedXlsx.js'
import { getMeta } from '../db/db.js'
import { classLabel } from '../lib/classes.js'
import { ipSplit, ipCounts, ipSuffix } from '../lib/ipFilter.js'
import { listSaved } from '../lib/resultsSaved.js'
import { loadGradeSettings } from '../lib/gradeStore.js'
import { gradeFn } from '../lib/transmute.js'
import { cleanPass } from '../lib/mps.js'
import { PACKAGE_TABS, buildPackage, packageWorkbook } from '../lib/resultsPackage.js'
import { fitsTemplate, packageFromTemplate } from '../lib/resultsTemplate.js'
import { loadTemplate } from '../lib/ecrTemplateFiles.js'
import { testLabel } from '../lib/fileNames.js'
import './resultsPage.css'
import './trPage.css'
import './mpsPage.css'
import './itemAnalysis.css'
import './competencyPage.css'
import './resultsCompact.css'

export const SAVED_VIEW_KEY = 'savedView' // the id of the saved package this page shows (set by Test Results > Open)
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) }

// Test Results > Open: one saved results package on its own page, read only (the five tabs of Test Checker > Results, without the Test Checker).
// The package is rebuilt from the scores kept for the test, with the passing mark and school head that were saved with it.
export default function SavedResultView({ school, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const year = school.schoolYear
  const [state, setState] = useState({ ready: false })
  const [tab, setTab] = useState(PACKAGE_TABS[0].id)
  const [note, setNote] = useState('')
  const [group, setGroup] = useState('all') // all | ip | non: the report (and the download) is for these learners

  useEffect(() => {
    (async () => {
      const [id, saved, tests, classes, learners, gradeSet] = await Promise.all([getMeta(SAVED_VIEW_KEY), listSaved(), listTests(year), listClasses(year), listAllLearners(), loadGradeSettings().catch(() => null)])
      const entry = saved.find((x) => x.id === id) || null
      const test = entry ? tests.find((t) => t.id === entry.id) || null : null
      const records = test ? await listScores(test.id) : []
      setState({ ready: true, entry, test, classes, learners, gradeSet, records })
    })().catch(() => setState({ ready: true, entry: null }))
  }, [year])

  const { entry, test, classes, learners, gradeSet, records } = state
  const cls = test ? classes.find((c) => c.id === test.classId) || null : null
  const pass = entry ? cleanPass(entry.pass) : 0
  const classMates = useMemo(() => (test ? (learners || []).filter((l) => l.classId === test.classId) : []), [test, learners])
  const nIp = ipCounts(classMates).ip
  const mates = useMemo(() => ipSplit(classMates, group), [classMates, group])
  const pkg = useMemo(() => (test ? buildPackage({ test, learners: mates, records, pass, grade: gradeFn(gradeSet, test.schoolYear) }) : null), [test, mates, records, pass, gradeSet])
  const suffix = ipSuffix(group) // goes into the file names
  const withSuffix = (name) => (suffix ? name.replace(/(\.[A-Za-z0-9]+)$/, suffix + '$1') : name)
  const res = pkg?.res

  const download = async () => {
    setNote('')
    const head = entry.head || ''
    let bytes
    try { bytes = fitsTemplate(pkg) ? await packageFromTemplate(await loadTemplate('TR'), { pkg, school, test, cls, head, group }) : packageWorkbook({ pkg, school, test, cls, head }) } catch { bytes = packageWorkbook({ pkg, school, test, cls, head }) }
    let rows = [] // the checked answer sheets (answers of every learner, and the pictures when they were kept)
    try {
      rows = await checkedRows({ test, records, learners: mates, pics: await listPics(test.id), render: renderPicBytes })
      bytes = await addCheckedSheets(bytes, { school, test, cls, head, rows })
    } catch { /* the file is saved without them */ }
    const give = (data, type, name) => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    }
    give(bytes, XLSX_TYPE, withSuffix(entry.file || 'Results package.xlsx'))
    // the pictures of the checked sheets (score and rings on them) go with it, in a zip
    let zipped = null
    try { zipped = checkedImagesZip(rows) } catch { /* no zip */ }
    if (zipped) { await new Promise((r) => setTimeout(r, 400)); give(zipped, 'application/zip', withSuffix(checkedZipName(test, cls, school.schoolYear))) }
    setNote(tr(zipped ? 'The Excel file and the zip of the checked sheet pictures were saved to your downloads.' : 'The Excel file was saved to your downloads.'))
  }

  if (!state.ready) return null
  const back = <button type="button" className="btn secondary" onClick={() => onGo('report-saved')}><span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}><Icon name="arrow" size={16} /></span> {tr('Back to Test Results')}</button>
  if (entry?.kind === 'builder') return <SavedBuilderView entry={entry} school={school} onGo={onGo} />
  if (!entry || !test || !pkg) return (
    <div className="card empty-state">
      <h3>{tr('This saved package is not available')}</h3>
      <p className="muted">{tr('It was removed, or its test no longer exists. Go back to the list of saved packages.')}</p>
      <div className="actions" style={{ justifyContent: 'center' }}>{back}</div>
    </div>
  )
  return (
    <div className="card roster rs-saved-view">
      <div className="roster-head">
        <div className="rs-headline">
          <IconBtn icon="back" label={tr('Back to Test Results')} onClick={() => onGo('report-saved')} />
          <div>
            <h3>{entry.name}</h3>
            <p className="muted" style={{ marginTop: 2 }}>{entry.file}</p>
          </div>
        </div>
        <div className="head-actions">
          <IconBtn icon="backup" variant="gold" label={group === 'ip' ? tr('Download Excel (IP only)') : group === 'non' ? tr('Download Excel (Non-IP only)') : tr('Download Excel')} onClick={download} disabled={!mates.length} />
        </div>
      </div>
      {note && <p className="save-note rs-note" role="status">{note}</p>}
      <div className="chips">
        {cls && <span className="chip">{tr(classLabel(cls))}</span>}
        <span className="chip">{tr('Saved')} <b>{when(entry.at)}</b></span>
        <span className="chip">{fmt('{a} of {b} learners with a score', { a: res.scored.length, b: res.rows.length })}</span>
        {res.summary.n > 0 && <span className="chip">MPS <b>{res.summary.mps}%</b></span>}
        <span className="chip">{tr('Passing mark (%)')} <b>{pass}</b></span>
        {entry.head && <span className="chip">{tr('Noted by (school head)')}: <b>{entry.head}</b></span>}
      </div>
      <div className="rec-tabs" style={{ margin: '6px 0 6px' }}>
        <div className="seg" role="group" aria-label={tr('Report for')} style={{ flexWrap: 'wrap' }}>
          {[['all', tr('All learners'), classMates.length], ['ip', 'IP', nIp], ['non', 'Non-IP', classMates.length - nIp]].map(([id, label, n]) => (
            <button type="button" key={id} className={group === id ? 'on' : ''} aria-pressed={group === id} onClick={() => setGroup(id)}>{label} ({n})</button>
          ))}
        </div>
      </div>
      <div className="rs-tabs" role="group" aria-label={tr('Results')}>
        {PACKAGE_TABS.map((t) => <button type="button" key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{tr(t.label)}</button>)}
      </div>
      <PackageBody pkg={pkg} tab={tab} />
    </div>
  )
}
