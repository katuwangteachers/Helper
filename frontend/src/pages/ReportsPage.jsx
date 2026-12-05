import { useEffect } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import SavedResultsPage from './SavedResultsPage.jsx'
import SavedResultView from './SavedResultView.jsx'
import BuilderPage from './BuilderPage.jsx'
import { REPORT_TABS, isReportTab } from '../nav.js'
import { getMeta, setMeta } from '../db/db.js'
import './reportsPage.css'

// Reports: the side panel lists the three reports as sub-links (the tab strip is gone). The report is the page id (hash), so links and Back keep working.
// The class record stays its own page. Each report keeps its own page code; its own title block is hidden here (the top header shows it).
export default function ReportsPage({ tab, school, schoolDone, onGo }) {
  const current = isReportTab(tab) || tab === 'report-view' || tab === 'report-builder' ? tab : null

  // Opened as plain "Reports" (or an old link): go to the report used last (or Item analysis).
  useEffect(() => {
    if (current) { if (current !== 'report-view' && current !== 'report-builder') setMeta('reportTab', current).catch(() => {}); return }
    getMeta('reportTab').then((v) => onGo(isReportTab(v) ? v : REPORT_TABS[0])).catch(() => onGo(REPORT_TABS[0]))
  }, [current, onGo])

  const props = { school, schoolDone, onGo }
  let body = null
  if (current === 'report-saved') body = <SavedResultsPage {...props} />
  else if (current === 'report-view') body = <SavedResultView {...props} />
  else if (current === 'report-builder') body = <BuilderPage {...props} />

  return (
    <section className="page wide">
      <PageHeader id="reports" onGo={onGo} />
      <div className="rp-body">{body}</div>
    </section>
  )
}
