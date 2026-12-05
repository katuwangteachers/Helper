import { useEffect, useState } from 'react'
import { useT } from '../components/LangContext.jsx'
import { Icon } from '../components/Icons.jsx'
import Modal from '../components/Modal.jsx'
import { listSaved, deleteRecord } from '../lib/resultsSaved.js'
import { setMeta } from '../db/db.js'
import { SAVED_VIEW_KEY } from './SavedResultView.jsx'
import './resultsPage.css'

const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) }

// Reports > Saved results (results S1c): every results package saved from Test Checker > Results. Kept in the school year's database.
// Same look as the Classes roster: a card with a title and chips, the shared table, round slate keys that float over the row, a pop-up to confirm.
export default function SavedResultsPage({ onGo }) {
  const tr = useT()
  const [list, setList] = useState(null)
  const [ask, setAsk] = useState(null)
  useEffect(() => { listSaved().then(setList).catch(() => setList([])) }, [])
  const open = async (id) => { try { await setMeta(SAVED_VIEW_KEY, id) } catch { /* the page then says the package is not available */ } onGo('report-view') }
  const remove = async () => { const id = ask.id; setAsk(null); setList(await deleteRecord(id).catch(() => list)) }

  if (list === null) return null
  if (!list.length) return (
    <div className="card empty-state">
      <h3>{tr('No saved results yet')}</h3>
      <p className="muted">{tr('No results package is saved yet. Open Test Checker > Results and press Save package.')}</p>
      <div className="actions" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn" onClick={() => onGo('results')}>{tr('Go to Results')}</button>
        <button type="button" className="btn secondary" onClick={() => onGo('report-builder')}>{tr('Builder')}</button>
      </div>
    </div>
  )
  return (
    <div className="card roster rs-saved">
      <div className="roster-head">
        <div>
          <h3>{tr('Saved packages')}</h3>
          <p className="muted" style={{ marginTop: 2 }}>{tr('Saving a test again replaces its record. Open a record to see its results and save the Excel file again.')}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn secondary" onClick={() => onGo('report-builder')}><Icon name="edit" size={16} /> {tr('Builder')}</button>
        </div>
      </div>
      <div className="chips">
        <span className="chip"><b>{list.length}</b> {tr('packages')}</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>#</th><th>{tr('Test')}</th><th>{tr('Saved')}</th><th>{tr('Learners')}</th><th>MPS</th><th>{tr('Noted by (school head)')}</th><th><span className="sr">{tr('Actions')}</span></th></tr></thead>
          <tbody>{list.map((x, i) => (
            <tr key={x.id}>
              <td className="num">{i + 1}</td>
              <td className="rs-name">{x.name}<small>{x.file}</small></td>
              <td>{when(x.at)}</td>
              <td className="mono">{x.scored} / {x.of}</td>
              <td className="mono">{x.mps === null || x.mps === undefined ? <span className="dim">-</span> : `${x.mps}%`}</td>
              <td>{x.head || <span className="dim">-</span>}</td>
              <td className="row-actions">
                <div className="row-float">
                  <button type="button" className="icon-btn fab" title={tr('Open')} aria-label={`${tr('Open')} ${x.name}`} onClick={() => open(x.id)}><Icon name="arrow" size={16} /></button>
                  <button type="button" className="icon-btn fab danger" title={tr('Remove')} aria-label={`${tr('Remove')} ${x.name}`} onClick={() => setAsk(x)}><Icon name="trash" size={16} /></button>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {ask && (
        <Modal title={tr('Remove this saved package?')} onClose={() => setAsk(null)}>
          <p><strong>{ask.name}</strong> {tr('will be removed from this device. This cannot be undone.')}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setAsk(null)}>{tr('Cancel')}</button>
            <button type="button" className="btn danger" onClick={remove}>{tr('Remove package')}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
