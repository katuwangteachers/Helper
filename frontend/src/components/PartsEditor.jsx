import { useT } from './LangContext.jsx'
import IconBtn from './IconBtn.jsx'
import { PART_TYPES, MC_CHOICES, TAG_STYLES, MAX_ITEMS, MAX_POOL, emptyPart, partRanges, partSummary, poolSizeOf, romanOf } from '../lib/tests.js'

// The parts of the test: type, items, points. Lives in a pop-up on the Test page (it was the longest block of the page).
export default function PartsEditor({ test, onChange }) {
  const tr = useT()
  const ranges = partRanges(test)
  const parts = test.parts
  const setPart = (i, patch) => onChange({ parts: parts.map((p, k) => (k === i ? { ...p, ...patch } : p)) })
  const addPart = (type) => onChange({ parts: [...parts, emptyPart(type)] })
  const removePart = (i) => onChange({ parts: parts.filter((_, k) => k !== i) })
  const movePart = (i, d) => {
    const next = [...parts]; const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange({ parts: next })
  }
  return (
    <>
      {parts.map((p, i) => (
        <div className="part" key={p.id}>
          <div className="part-head">
            <strong className="part-no">{tr('Part')} {romanOf(i)}</strong>
            <span className="muted">{tr('Items')} {ranges[i]?.text}</span>
            {parts.length > 1 && (<span className="part-tools">
              <IconBtn sm icon="up" label={tr('Move up')} onClick={() => movePart(i, -1)} disabled={i === 0} />
              <IconBtn sm icon="chevron" label={tr('Move down')} onClick={() => movePart(i, 1)} disabled={i === parts.length - 1} />
              <IconBtn sm icon="trash" variant="danger" label={tr('Remove')} onClick={() => removePart(i)} />
            </span>)}
          </div>
          <div className="part-grid">
            <label className="field"><span className="field-label">{tr('Type')}</span>
              <select value={p.type} onChange={(e) => setPart(i, { type: e.target.value })}>
                {PART_TYPES.map((x) => <option key={x.value} value={x.value}>{tr(x.label)}</option>)}
              </select>
            </label>
            <label className="field"><span className="field-label">{tr('Items')}</span>
              <input type="number" min="1" max={MAX_ITEMS} value={p.count} onChange={(e) => setPart(i, { count: e.target.value })} />
            </label>
            <label className="field"><span className="field-label">{tr('Points per item')}</span>
              <input type="number" min="0.5" step="0.5" value={p.points} onChange={(e) => setPart(i, { points: e.target.value })} />
            </label>
            {p.type === 'mc' && (
              <label className="field"><span className="field-label">{tr('Choices')}</span>
                <select value={p.choices} onChange={(e) => setPart(i, { choices: Number(e.target.value) })}>
                  {MC_CHOICES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                </select>
              </label>
            )}
            {p.type === 'pool' && (
              <>
                <label className="field"><span className="field-label">{tr('Tags')}</span>
                  <select value={p.tagStyle} onChange={(e) => setPart(i, { tagStyle: e.target.value })}>
                    {TAG_STYLES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                  </select>
                </label>
                {!p.useOnce && (
                  <label className="field"><span className="field-label">{tr('Words in the pool')}</span>
                    <input type="number" min="2" max={MAX_POOL} value={p.poolSize} onChange={(e) => setPart(i, { poolSize: e.target.value })} />
                  </label>
                )}
                <label className="check"><input type="checkbox" checked={p.useOnce} onChange={(e) => setPart(i, { useOnce: e.target.checked })} /> {tr('Use each word once')}</label>
              </>
            )}
          </div>
          <p className="muted part-sum">{tr(partSummary(p))}{p.type === 'pool' && p.useOnce ? ` · ${poolSizeOf(p)} ${tr('words, one for each item')}` : ''}</p>
        </div>
      ))}
      <div className="add-part">
        <span className="add-part-label">+ {tr('Add part')}</span>
        <button type="button" className="btn secondary" onClick={() => addPart('mc')}>+ {tr('Multiple choice')}</button>
        <button type="button" className="btn secondary" onClick={() => addPart('tf')}>+ {tr('True or False')}</button>
        <button type="button" className="btn secondary" onClick={() => addPart('pool')}>+ {tr('Word pool')}</button>
      </div>
    </>
  )
}
