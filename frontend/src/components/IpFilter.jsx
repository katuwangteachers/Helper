import { useT } from './LangContext.jsx'
import { ipCounts } from '../lib/ipFilter.js'

// The small All / IP / Non-IP switch (same look as the other segmented switches). `list` = every learner of the class (for the counts).
export default function IpFilter({ value, onChange, list }) {
  const tr = useT()
  const n = ipCounts(list)
  return (
    <div className="field ip-filter">
      <span className="field-label">{tr('Learners')}</span>
      <div className="seg" role="group" aria-label={tr('Learners')}>
        {[['all', tr('All')], ['ip', 'IP'], ['non', 'Non-IP']].map(([id, label]) => (
          <button type="button" key={id} className={value === id ? 'on' : ''} aria-pressed={value === id} onClick={() => onChange(id)}>{label} ({n[id]})</button>
        ))}
      </div>
    </div>
  )
}
