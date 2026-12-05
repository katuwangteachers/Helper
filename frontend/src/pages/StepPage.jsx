import PageHeader from '../components/PageHeader.jsx'
import { PAGES, toolOf, pageText } from '../nav.js'
import { useT } from '../components/LangContext.jsx'

// Placeholder for pages that do not have real content yet.
export default function StepPage({ step, onGo, schoolDone }) {
  const t = useT()
  const p = pageText(step, t)
  const tool = toolOf(step)
  const i = tool ? tool.steps.indexOf(step) : -1
  const prev = tool && tool.steps[i - 1]
  const next = tool && tool.steps[i + 1]
  return (
    <section className="page">
      <PageHeader id={step} onGo={onGo} />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{t('Set up your school first')}.</strong> {t('It is printed on every answer sheet and report.')}</p>
          <button type="button" className="btn" onClick={() => onGo('school')}>{t('Go to School')}</button>
        </div>
      )}
      <div className="card empty"><p>{p.hint}</p></div>
      {tool && (
        <div className="actions">
          {prev && <button type="button" className="btn secondary" onClick={() => onGo(prev)}>{t('Back')}: {t(PAGES[prev].label)}</button>}
          {next && <button type="button" className="btn" onClick={() => onGo(next)}>{t('Next')}: {t(PAGES[next].label)}</button>}
        </div>
      )}
    </section>
  )
}
