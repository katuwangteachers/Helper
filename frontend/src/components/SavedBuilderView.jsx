import { useEffect, useMemo, useState } from 'react'
import { useT } from './LangContext.jsx'
import { Icon } from './Icons.jsx'
import IconBtn from './IconBtn.jsx'
import PackageBody from './PackageBody.jsx'
import { loadBuild } from '../lib/trBuilderStore.js'
import { groupOf, guessSubject } from '../lib/trBuilder.js'
import { builderPackage, BUILDER_TABS } from '../lib/trBuilderPackage.js'
import { trWorkbook } from '../lib/trXlsx.js'
import { packageFromTemplate } from '../lib/resultsTemplate.js'
import { loadTemplate } from '../lib/ecrTemplateFiles.js'
import { TEMPLATE_TOP } from '../lib/trSheet.js'
import { listClasses } from '../lib/classStore.js'
import { getMeta } from '../db/db.js'
import { ipSuffix } from '../lib/ipFilter.js'
import { testStem, fileOf } from '../lib/fileNames.js'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) }

// builder S6: Test Results > Open for a result made in the Builder. Same card and tabs as a saved package; typed data only has three of the five tabs.
export default function SavedBuilderView({ entry, school = {}, onGo }) {
  const tr = useT()
  const [build, setBuild] = useState(undefined) // undefined = loading, null = gone
  const [tab, setTab] = useState(BUILDER_TABS[0].id)
  const [group, setGroup] = useState('all')
  const [note, setNote] = useState('')
  useEffect(() => { loadBuild(entry.id).then(setBuild).catch(() => setBuild(null)) }, [entry.id])
  const pkg = useMemo(() => (build ? builderPackage(build, group, entry.pass) : null), [build, group, entry.pass])
  if (build === undefined) return null
  const back = <button type="button" className="btn secondary" onClick={() => onGo('report-saved')}><span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}><Icon name="arrow" size={16} /></span> {tr('Back to Test Results')}</button>
  if (!build || !pkg) return (
    <div className="card empty-state">
      <h3>{tr('This saved package is not available')}</h3>
      <p className="muted">{tr('It was removed, or its test no longer exists. Go back to the list of saved packages.')}</p>
      <div className="actions" style={{ justifyContent: 'center' }}>{back}</div>
    </div>
  )
  // the Excel file is the Test result sheet (Correct response + Mastery and competency), for the group that is shown
  const download = async () => {
    setNote('')
    try {
      const year = school.schoolYear
      const [classes, head] = await Promise.all([listClasses(year).catch(() => []), getMeta('trHead').catch(() => '')])
      const cls = classes.find((c) => c.id === build.classId) || null
      const test = { title: entry.name, subject: build.subject || build.source?.subject || guessSubject(entry.name, cls), term: build.term || build.source?.term || '', schoolYear: year }
      const h = head ? String(head) : ''
      // the same file as Test Checker > Results (the DepEd TR template), with the sheets a typed result can fill: Correct response, Passing and score spread, Competency follow-up
      let bytes
      try {
        if (!(build.hp >= 1 && build.hp <= TEMPLATE_TOP)) throw new Error('TOO_BIG')
        bytes = await packageFromTemplate(await loadTemplate('TR'), { pkg, school, test, cls, head: h, only: ['PASSING AND SCORE SPREAD', 'COMPETENCY FOLLOW-UP'], group })
      } catch { bytes = trWorkbook({ sheet: pkg.sheet, school, test, cls, head: h }) }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([bytes], { type: XLSX_TYPE }))
      const name = fileOf(testStem(test, cls, year), 'Test result sheet', 'xlsx')
      const suffix = ipSuffix(group)
      a.download = suffix ? name.replace(/(\.[A-Za-z0-9]+)$/, suffix + '$1') : name
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      setNote(tr('The Excel file was saved to your downloads.'))
    } catch { setNote(tr('The Excel file could not be made.')) }
  }
  const n = (w) => groupOf(build, w) && builderPackage(build, w).sheet.cases
  const st = pkg.sheet.stats
  return (
    <div className="card roster rs-saved-view">
      <div className="roster-head">
        <div className="rs-headline">
          <IconBtn icon="back" label={tr('Back to Test Results')} onClick={() => onGo('report-saved')} />
          <div>
            <h3>{entry.name}</h3>
            <p className="muted" style={{ marginTop: 2 }}>{tr('Typed result (Builder)')}</p>
          </div>
        </div>
        <div className="head-actions">
          <IconBtn icon="backup" variant="gold" label={group === 'ip' ? tr('Download Excel (IP only)') : group === 'non' ? tr('Download Excel (Non-IP only)') : tr('Download Excel')} onClick={download} disabled={!pkg.sheet.cases} />
          <IconBtn icon="edit" label={tr('Edit in Builder')} onClick={() => onGo('report-builder')} />
        </div>
      </div>
      {note && <p className="save-note rs-note" role="status">{note}</p>}
      <div className="chips">
        <span className="chip">{tr('Saved')} <b>{when(entry.at)}</b></span>
        <span className="chip">{tr('Highest possible score')} <b>{build.hp}</b></span>
        {st.mps !== null && <span className="chip">MPS <b>{st.mps}%</b></span>}
      </div>
      <div className="rec-tabs" style={{ margin: '6px 0 6px' }}>
        <div className="seg" role="group" aria-label={tr('Report for')} style={{ flexWrap: 'wrap' }}>
          {[['all', tr('All learners')], ['ip', 'IP'], ['non', 'Non-IP']].map(([id, label]) => (
            <button type="button" key={id} className={group === id ? 'on' : ''} aria-pressed={group === id} onClick={() => setGroup(id)}>{label} ({n(id)})</button>
          ))}
        </div>
      </div>
      <div className="rs-tabs" role="group" aria-label={tr('Results')}>
        {BUILDER_TABS.map((t) => <button type="button" key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{tr(t.label)}</button>)}
      </div>
      <PackageBody pkg={pkg} tab={tab} />
    </div>
  )
}
