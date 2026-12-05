import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { buildTos, detectColumns, gridFromText, readTosFile, toCompetencies } from '../lib/tos.js'
import { resizeParts, testError, totalItems } from '../lib/tests.js'
import { readTestPaper } from '../lib/paper.js'
import './importDialog.css'

const FIELDS = [
  ['name', 'Competency'], ['code', 'Code'], ['items', 'Item placement'], ['count', 'Number of items'], ['level', 'Cognitive level'],
]

// Upload or paste a Table of Specification, match its columns, check the preview, then use it for the test.
// builder S5b: `initialFile` = a file already dropped on the page (read at once). `builder` = the Test Results Builder: only competencies are used
// (no parts, key or title from a paper) and the highest possible score is not changed by the file.
export default function TosDialog({ test, onUse, onTemplate, onClose, initialFile = null, builder = false }) {
  const tr = useT()
  const [grid, setGrid] = useState(null)
  const [fileName, setFileName] = useState('')
  const [cfg, setCfg] = useState(null)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [over, setOver] = useState(false)
  const [resize, setResize] = useState(true)
  const [paper, setPaper] = useState(null)
  const [opt, setOpt] = useState({ parts: true, key: true, info: true })
  const fileRef = useRef(null)

  const start = (g, name = '') => {
    const d = detectColumns(g)
    setGrid(g); setFileName(name); setCfg({ headerRow: d.headerRow, map: d.map, levelCols: d.levelCols, headers: d.headers, found: d.found }); setErr('')
  }
  const load = async (f) => {
    if (!f) return
    setErr('')
    if (f.size > 8 * 1024 * 1024) return setErr(tr('That file is too big (over 8 MB).'))
    try {
      const buf = await f.arrayBuffer()
      let pap = null
      if (!builder && /\.docx$/i.test(f.name)) { try { pap = await readTestPaper(new Uint8Array(buf)) } catch { pap = null } }
      setPaper(pap && (pap.parts.length || pap.key.length) ? pap : null)
      if (pap?.tosGrid) return start(pap.tosGrid, f.name)
      if (pap && (pap.parts.length || pap.key.length)) return start([['Competency', 'Item placement']], f.name)
      const r = await readTosFile(buf, f.name); start(r.grid, f.name)
    } catch (e) { setErr(tr(e.message || 'Could not read that file.')) }
  }
  useEffect(() => { if (initialFile) load(initialFile) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const readPaste = () => {
    const g = gridFromText(text)
    if (g.length < 2) return setErr(tr('Paste the whole table, with its header row, copied from Word, PDF or Excel.'))
    setPaper(null); start(g)
  }
  const built = useMemo(() => (grid && cfg ? buildTos(grid, cfg) : null), [grid, cfg])
  const setMap = (k, v) => setCfg((c) => ({ ...c, map: { ...c.map, [k]: v === 'levels' ? 'levels' : Number(v) } }))

  const usePaperParts = !!paper && paper.parts.length > 0 && opt.parts
  const baseTest = usePaperParts ? { ...test, parts: paper.parts } : test
  const have = totalItems(baseTest)
  const newParts = !builder && built && built.total > 0 && built.total !== have ? resizeParts(baseTest.parts, built.total) : null
  const canResize = !!newParts && !testError({ ...baseTest, parts: newParts })
  const mismatch = built && built.total > 0 && (builder ? built.total > have : built.total !== have)
  const comps = built ? toCompetencies(built.rows).map((c) => (builder ? { ...c, level: '' } : c)) : []
  const existing = (test.competencies || []).length

  const resizing = mismatch && resize && canResize
  const use = () => {
    const patch = {}
    if (built.rows.length) patch.competencies = comps
    if (resizing) patch.parts = newParts; else if (usePaperParts) patch.parts = paper.parts
    if (paper && opt.key && paper.key.length) patch.key = paper.key
    if (paper && opt.info) {
      if (!test.title && paper.title) patch.title = paper.title
      if (!test.subject && paper.subject) patch.subject = paper.subject
      if (paper.term) patch.term = paper.term
    }
    onUse(patch)
  }
  const effective = resizing ? built?.total : have

  return (
    <Modal title={tr('Upload your Table of Specification')} onClose={onClose} wide>
      {!grid ? (
        <>
          <div className={`drop ${over ? 'over' : ''}`}
               onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
               onDrop={(e) => { e.preventDefault(); setOver(false); load(e.dataTransfer.files?.[0]) }}>
            <input ref={fileRef} type="file" hidden accept=".xls,.xlsx,.xlsm,.docx,.doc,.pdf,application/pdf,.csv,.tsv,.txt,text/csv,text/plain"
                   onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; load(f) }} />
            <p style={{ margin: '0 0 8px' }}>{tr('Drop your TOS here, or')} <button type="button" className="linklike" onClick={() => fileRef.current?.click()}>{tr('choose a file')}</button>.</p>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{builder
              ? tr('Excel (.xlsx, .xls), Word (.docx), PDF with text, or CSV. It needs a header row with the competency and its item numbers.')
              : tr('Excel (.xlsx, .xls), Word (.docx) or CSV. A Word test paper (questions, answer key table and TOS table) fills the parts, key and TOS in one go. It needs a header row with the competency and its item numbers.')}</p>
          </div>
          {err && <p className="error" role="alert">{err}</p>}
          <details className="paste-box" open={!!text}>
            <summary>{tr('Or paste the table (from a PDF or old Word file)')}</summary>
            <textarea className="paste" rows={6} aria-label={tr('Or paste the table (from a PDF or old Word file)')} value={text} onChange={(e) => setText(e.target.value)}
                      placeholder={'Competency\tCode\tItem placement\nIdentifies fractions\tM3NS-Ic-1\t1-5'} />
            <div className="actions"><button type="button" className="btn secondary" disabled={!text.trim()} onClick={readPaste}>{tr('Read pasted table')}</button></div>
          </details>
          <p className="muted" style={{ marginTop: 12 }}>
            {tr('No file yet?')} <button type="button" className="linklike" onClick={onTemplate}>{tr('Download the TOS template')}</button> (Excel).
          </p>
          <div className="modal-foot"><button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button></div>
        </>
      ) : (
        <>
          <p className="import-file" role="status">
            <strong>{fileName || tr('Pasted table')}</strong>
            {' '}<button type="button" className="linklike" onClick={() => { setGrid(null); setCfg(null); setPaper(null); setErr('') }}>{tr('Choose another')}</button>
          </p>
          {!cfg.found && <p className="warn-line">{tr('I could not find a header row. Pick the column for each field below.')}</p>}

          {paper && (
            <>
              <h4 className="tos-h">{tr('From the test paper')}</h4>
              <div className="tos-match">
                {paper.parts.length > 0 && <label className="check"><input type="checkbox" checked={opt.parts} onChange={(e) => setOpt({ ...opt, parts: e.target.checked })} /> {tr('Set the parts:')} {paper.parts.map((p, i) => `${tr('Part')} ${i + 1} ${p.type === 'tf' ? tr('True or False') : `multiple choice A-${String.fromCharCode(64 + p.choices)}`}, ${p.count} ${tr('items')}`).join('; ')}</label>}
                {paper.key.length > 0 && <label className="check"><input type="checkbox" checked={opt.key} onChange={(e) => setOpt({ ...opt, key: e.target.checked })} /> {tr('Use its answer key')} ({paper.key.filter(Boolean).length} {tr('answers')})</label>}
                <label className="check"><input type="checkbox" checked={opt.info} onChange={(e) => setOpt({ ...opt, info: e.target.checked })} /> {tr('Fill the empty title and subject')}{paper.term ? ', ' + tr('and set Term') + ' ' + paper.term : ''}: {[paper.title, paper.subject].filter(Boolean).join(' · ')}</label>
                {paper.notes.map((n, i) => <p className="warn-line" key={i}>{n}</p>)}
              </div>
            </>
          )}
          <h4 className="tos-h">{tr(paper ? '1. Match the TOS columns' : '1. Match the columns')}</h4>
          <div className="tos-map">
            {FIELDS.filter(([k]) => !(builder && k === 'level')).map(([k, label]) => (
              <label className="field" key={k}><span className="field-label">{tr(label)}</span>
                <select value={String(cfg.map[k])} onChange={(e) => setMap(k, e.target.value)}>
                  <option value="-1">{tr('(none)')}</option>
                  {k === 'items' && cfg.levelCols.length > 0 && <option value="levels">{tr('From the level columns')}</option>}
                  {cfg.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>

          <h4 className="tos-h">{tr('2. Check what will be used')}</h4>
          {built.rows.length === 0 ? (
            <p className={paper ? 'muted' : 'error'} role={paper ? undefined : 'alert'}>{tr(paper ? 'No TOS table in this paper. The parts and key above can still be used.' : 'No competencies found. Choose the Competency column above.')}</p>
          ) : (
            <div className="table-wrap short">
              <table className="table">
                <thead><tr><th>{tr('Competency')}</th><th>{tr('Code')}</th><th>{tr('Items')}</th>{!builder && <th>{tr('Level')}</th>}</tr></thead>
                <tbody>
                  {built.rows.map((r, i) => (
                    <tr key={i} className={r.problems.length || r.max > effective ? 'tos-bad' : ''}>
                      <td>{r.name}</td><td>{r.code}</td><td>{r.items || '-'}</td>{!builder && <td>{r.level ? tr(r.level) : '-'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted tos-sum">{built.rows.length} {tr('competency / competencies').split(' / ')[built.rows.length === 1 ? 0 : 1]} &middot; {built.rows.reduce((n, r) => n + r.count, 0)} {tr('items tagged')}{built.total ? ` · ${tr('highest item')} ${built.total}` : ''}</p>
          {built.notes.length > 0 && (
            <ul className="tos-notes">{built.notes.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}{built.notes.length > 6 && <li>{tr('...and {n} more.').replace('{n}', built.notes.length - 6)}</li>}</ul>
          )}
          {mismatch && (
            <div className="tos-match">
              {!builder && <p style={{ margin: '0 0 6px' }}>{tr(have === 1 ? 'Your TOS goes up to item {a}, but this test has {b} item.' : 'Your TOS goes up to item {a}, but this test has {b} items.').replace('{a}', built.total).replace('{b}', have)}</p>}
              {builder
                ? <p className="warn-line">{tr(have ? 'Your TOS has items beyond the highest possible score. Raise the highest possible score, then upload again. Rows with items outside the test are shown in red.' : 'Type the highest possible score first, then upload again. Rows with items outside the test are shown in red.')}</p>
                : canResize
                ? <label className="check"><input type="checkbox" checked={resize} onChange={(e) => setResize(e.target.checked)} /> {tr('Make the test {n} items (changes the last part)').replace('{n}', built.total)}</label>
                : <p className="warn-line">{tr('Change the items in Parts to match, then upload again. Rows with items outside the test are shown in red.')}</p>}
            </div>
          )}
          {existing > 0 && built.rows.length > 0 && <p className="muted">{tr(existing === 1 ? 'This replaces the {n} competency now on the test.' : 'This replaces the {n} competencies now on the test.').replace('{n}', existing)}</p>}
          {err && <p className="error" role="alert">{err}</p>}
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
            <button type="button" className="btn" disabled={!built.rows.length && !paper} onClick={use}>{tr(built.rows.length ? 'Use this TOS' : 'Use this paper')}</button>
          </div>
        </>
      )}
    </Modal>
  )
}
