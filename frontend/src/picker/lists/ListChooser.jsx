import { useT } from '../../components/LangContext.jsx'
import { sourceOptions } from './source.js'

// The "List" chooser: classes, saved lists, quick list, numbers. A native select, so keyboard and phone behave like the rest of the app.
export default function ListChooser({ ctx, value, onChange }) {
  const tr = useT()
  const groups = sourceOptions(ctx)
  return (
    <label className="picker-list">
      <span className="picker-list-label">{tr('List')}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={tr('List')}>
        {groups.map((g) => (
          <optgroup key={g.group} label={tr(g.group)}>
            {g.options.map((o) => <option key={o.key} value={o.key}>{`${tr(o.label)} - ${o.n} ${tr(o.n === 1 ? 'item' : 'items')}`}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}
