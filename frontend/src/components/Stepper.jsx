import { PAGES } from '../nav.js'
import { useT } from './LangContext.jsx'
import { Icon } from './Icons.jsx'

// Step bar shown on every page of a tool: earlier steps are done, the current one is highlighted.
export default function Stepper({ tool, current, onGo, hints = {} }) {
  const t = useT()
  const idx = tool.steps.indexOf(current)
  return (
    <ol className="stepper" aria-label={`${t(tool.name)} ${t('steps')}`}>
      {tool.steps.map((id, i) => {
        const state = i === idx ? 'now' : i < idx ? 'done' : 'next'
        return (
          <li key={id} className={state}>
            <button type="button" onClick={() => onGo(id)} aria-current={state === 'now' ? 'step' : undefined}>
              <span className="num">{state === 'done' ? <Icon name="tick" size={14} /> : i + 1}</span>
              <span className="st-text"><span className="st-label">{t(PAGES[id].label)}</span>{hints[id] && <span className="st-hint">{hints[id]}</span>}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
