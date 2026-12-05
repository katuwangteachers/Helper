import { headOf } from '../nav.js'
import { useT } from './LangContext.jsx'

// Breadcrumb, page title and subtitle for the fixed top header (s29f). They stay in view while the page scrolls.
export default function TopTitle({ id, onGo }) {
  const t = useT()
  const h = headOf(id, t)
  return (
    <div className="top-title">
      {h.crumbs.length > 0 && (
        <nav className="crumbs" aria-label={t('Breadcrumb')}>
          {h.crumbs.map((c, i) => (
            <span key={i}>
              {c.go ? <button type="button" onClick={() => onGo(c.go)}>{c.label}</button> : <span>{c.label}</span>}
              <i aria-hidden="true">/</i>
            </span>
          ))}
          <strong>{h.current}</strong>
        </nav>
      )}
      <h1 className="top-h">{h.title}</h1>
      <p className="top-sub">{h.subtitle}</p>
    </div>
  )
}
