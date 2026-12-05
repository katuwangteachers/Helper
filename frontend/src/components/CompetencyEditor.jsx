import { useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import IconBtn from './IconBtn.jsx'
import { emptyCompetency, splitCode, parseItemRanges, itemsToText, itemList, competencyCoverage } from '../lib/tests.js'

// Competency table: which skill each item tests. Optional; scores and item analysis work without it.
export default function CompetencyEditor({ test, bank, onChange, onBank, wrap = false }) {
  const tr = useT()
  const [showBank, setShowBank] = useState(false)
  const rows = test.competencies || []
  const total = itemList(test).length
  const cov = competencyCoverage(test)

  const setRow = (id, patch) => onChange({ competencies: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) })
  const addRow = () => onChange({ competencies: [...rows, emptyCompetency()] })
  const removeRow = (id) => onChange({ competencies: rows.filter((r) => r.id !== id) })

  // After typing a name: split "[code]" out, and fill the code from the bank when the name is known.
  const nameDone = (r) => {
    const s = splitCode(r)
    const hit = !s.code && bank.find((b) => b.name.toLowerCase() === s.name.trim().toLowerCase() && b.code)
    setRow(r.id, { name: s.name, code: hit ? hit.code : s.code })
  }
  const codeDone = (r) => {
    const hit = !r.name.trim() && r.code.trim() && bank.find((b) => b.code.toLowerCase() === r.code.trim().toLowerCase())
    if (hit) setRow(r.id, { name: hit.name })
  }
  const itemsDone = (r) => {
    const p = parseItemRanges(r.items, total)
    if (!p.problems.length) setRow(r.id, { items: itemsToText(p.items) })
  }
  const allItems = () => itemsToText(Array.from({ length: total }, (_, i) => i + 1))

  return (
    <div className="key-box">
      <div className="key-head">
        <h3 className="parts-h">{tr('Competencies')} <span className="muted">({tr('optional, you can add them later')})</span></h3>
        <span className="chip"><b>{cov.tagged}</b> {tr('of')} {total} {tr('items tagged')}</span>
      </div>

      {rows.length === 0 ? (
        <p className="muted">{tr('Tag items to a competency (for example a MELC) to see the least mastered skills later. One competency for the whole test is fine too.')}</p>
      ) : (
        <div className="comp-rows">
          <div className="comp-row comp-head" aria-hidden="true"><span>{tr('Competency')}</span><span>{tr('Code')}</span><span>{tr('Items')}</span><span /></div>
          {rows.map((r) => {
            const p = parseItemRanges(r.items, total)
            return (
              <div key={r.id}>
                <div className="comp-row" style={wrap ? { alignItems: 'start' } : undefined}>
                  {wrap
                    ? <textarea className="comp-name" rows={2} value={r.name} aria-label={tr('Competency')} placeholder={tr('Describe the skill')}
                                onChange={(e) => setRow(r.id, { name: e.target.value.replace(/\n/g, ' ') })} onBlur={() => nameDone(r)} />
                    : <input value={r.name} list="comp-names" aria-label={tr('Competency')} placeholder={tr('Describe the skill')}
                             onChange={(e) => setRow(r.id, { name: e.target.value })} onBlur={() => nameDone(r)} autoComplete="off" />}
                  <input value={r.code} aria-label={tr('Code')} placeholder={tr('Optional')}
                         onChange={(e) => setRow(r.id, { code: e.target.value })} onBlur={() => codeDone(r)} autoComplete="off" />
                  <input value={r.items} aria-label={tr('Items')} placeholder="1-5, 8" aria-invalid={p.problems.length > 0}
                         onChange={(e) => setRow(r.id, { items: e.target.value })} onBlur={() => itemsDone(r)} autoComplete="off" />
                  <IconBtn sm icon="trash" variant="danger" label={tr('Remove')} onClick={() => removeRow(r.id)} />
                </div>
                {p.problems.length > 0 && <p className="error comp-err" role="alert">{tr(p.problems[0])}</p>}
              </div>
            )
          })}
        </div>
      )}
      <datalist id="comp-names">{bank.map((b, i) => <option key={i} value={b.name}>{b.code}</option>)}</datalist>

      <div className="actions">
        <button type="button" className="btn secondary" onClick={addRow}>+ {tr('Add competency')}</button>
        {rows.length === 0 && total > 0 && (
          <button type="button" className="btn secondary" onClick={() => onChange({ competencies: [{ ...emptyCompetency(), items: allItems() }] })}>{tr('One for the whole test')}</button>
        )}
        <button type="button" className="btn secondary" onClick={() => setShowBank(true)}>{tr('Bank')} ({bank.length})</button>
      </div>
      {cov.twice.length > 0 && <p className="warn-line">{tr(cov.twice.length === 1 ? 'Item {x} is in more than one competency. Each item should have one.' : 'Items {x} are in more than one competency. Each item should have one.').replace('{x}', itemsToText(cov.twice))}</p>}
      {rows.length > 0 && cov.untagged > 0 && <p className="muted key-note">{tr(cov.untagged === 1 ? '{n} item with no competency will show as "(No competency)". Rows with the same code, or the same name and no code, count as one.' : '{n} items with no competency will show as "(No competency)". Rows with the same code, or the same name and no code, count as one.').replace('{n}', cov.untagged)}</p>}

      {showBank && (
        <Modal title={tr('Competency bank')} onClose={() => setShowBank(false)}>
          <p className="muted">{tr('Names and codes you used in your tests. They are offered as you type. Removing one here does not change any test.')}</p>
          {bank.length === 0 ? <p>{tr('Nothing yet. A competency is added here when you save a test that uses it.')}</p> : (
            <div className="table-wrap short">
              <table className="table">
                <thead><tr><th>{tr('Competency')}</th><th>{tr('Code')}</th><th /></tr></thead>
                <tbody>
                  {bank.map((b, i) => (
                    <tr key={i}><td>{b.name}</td><td>{b.code}</td>
                      <td><IconBtn sm icon="trash" variant="danger" label={tr('Remove')} onClick={() => onBank(bank.filter((_, k) => k !== i))} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setShowBank(false)}>{tr('Done')}</button></div>
        </Modal>
      )}
    </div>
  )
}
