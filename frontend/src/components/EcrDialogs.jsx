import { useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { testName, totalPoints } from '../lib/tests.js'
import { learnerName } from '../lib/classes.js'
import { cellOf, scoreError, manualRecord, ABSENT_KINDS } from '../lib/record.js'
import { PRESETS, EXAM_NAMES, LAYOUTS, MAPEH_GROUP, layoutOf, presetsFor, weightError, cleanParts } from '../lib/ecr.js'

// One column: title and highest possible score, or a test from the Test Checker that fills it.
export function ColumnDialog({ comp, index, col, tests, taken, hasScores, onSave, onClear, onClose }) {
  const tr = useT()
  const [title, setTitle] = useState(col.title)
  const [hps, setHps] = useState(String(col.hps))
  const [testId, setTestId] = useState(col.testId)
  const [err, setErr] = useState('')
  const name = comp.key === 'ex' ? EXAM_NAMES[index] : `${comp.label} ${index + 1}`
  const choices = tests.filter((t) => t.id === col.testId || !taken.has(t.id))
  const pickTest = (id) => {
    setTestId(id); setErr('')
    const t = tests.find((x) => x.id === id)
    if (t) setTitle(testName(t))
  }
  const go = (e) => {
    e.preventDefault()
    const m = onSave({ title, hps, testId })
    if (m) setErr(m)
    else onClose()
  }
  return (
    <Modal title={name} onClose={onClose}>
      <form onSubmit={go}>
        <label className="field"><span className="field-label">{tr('Fill from a test (optional)')}</span>
          <select value={testId} onChange={(e) => pickTest(e.target.value)}>
            <option value="">{tr('No. I will type the scores.')}</option>
            {choices.map((t) => <option key={t.id} value={t.id}>{testName(t)} ({tr(`Term ${t.term}`)}, {totalPoints(t)} {tr('points')})</option>)}
          </select>
        </label>
        <label className="field"><span className="field-label">{tr('Title of activity (optional)')}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        </label>
        {!testId ? (
          <label className="field"><span className="field-label">{tr('Highest possible score')}</span>
            <input value={hps} onChange={(e) => { setHps(e.target.value); setErr('') }} inputMode="decimal" autoFocus autoComplete="off" />
          </label>
        ) : (
          <p className="muted">{tr('Checked papers and typed scores of this test fill the column.')}{hasScores ? ` ${tr('Scores typed in this column are kept but hidden while a test fills it.')}` : ''}</p>
        )}
        {err && <p className="error" role="alert">{tr(err)}</p>}
        <div className="modal-foot">
          {(col.testId || col.hps !== '' || col.title) && (
            <button type="button" className="ghost" onClick={() => {
              if (hasScores && !window.confirm(tr('Clear this column? The scores typed in it are removed.'))) return
              onClear(); onClose()
            }}>{tr('Clear column')}</button>
          )}
          <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button type="submit" className="btn">{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}

// A score of a column that a test fills: type it, or mark absent / excused. Saved with the test's scores.
export function TestScoreDialog({ learner, test, saved, onSave, onRemove, onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const cell = cellOf(saved, test)
  const total = totalPoints(test)
  const [kind, setKind] = useState(cell.kind === 'absent' || cell.kind === 'excused' ? cell.kind : 'score')
  const [score, setScore] = useState(cell.score !== null && cell.score !== undefined ? String(cell.score) : '')
  const [err, setErr] = useState('')
  const checked = saved && !saved.manual
  const go = async (e) => {
    e.preventDefault()
    if (kind === 'score') { const m = scoreError(score, total); if (m) return setErr(m) }
    await onSave(manualRecord({ test, learner, kind, score, previous: saved }))
    onClose()
  }
  return (
    <Modal title={`${learnerName(learner)} · ${testName(test)}`} onClose={onClose}>
      <form onSubmit={go}>
        {checked && <p className="print-warn">{tr('A checked paper is saved here')}{cell.score !== null ? ` (${cell.score} / ${cell.total})` : ''}. {tr('Saving a typed score or a mark replaces it.')}</p>}
        <div className="seg" role="group" aria-label={tr('What to record')}>
          <button type="button" className={kind === 'score' ? 'on' : ''} onClick={() => { setKind('score'); setErr('') }}>{tr('Score')}</button>
          {Object.entries(ABSENT_KINDS).map(([k, v]) => <button type="button" key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setErr('') }}>{tr(v)}</button>)}
        </div>
        {kind === 'score' ? (
          <label className="field"><span className="field-label">{fmt('Score out of {n}', { n: total || '?' })}</span>
            <input value={score} onChange={(e) => { setScore(e.target.value); setErr('') }} inputMode="decimal" autoFocus autoComplete="off" />
          </label>
        ) : <p className="muted">{tr(kind === 'absent' ? 'Absent: counts as 0 in the class record.' : 'Excused: this test is left out of the learner’s total.')}</p>}
        {err && <p className="error" role="alert">{tr(err)}</p>}
        <div className="modal-foot">
          {saved && <button type="button" className="ghost" onClick={async () => { await onRemove(saved.id); onClose() }}>{tr(checked ? 'Delete the checked score' : 'Clear')}</button>}
          <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button type="submit" className="btn">{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}

// Which version of the record this subject uses, its weights, its terms, and whether it is graded in parts.
export function SetupDialog({ rec, grade, onSave, onClose }) {
  const tr = useT()
  const [preset, setPreset] = useState(rec.preset)
  const [weights, setWeights] = useState(rec.weights.map(String))
  const [split, setSplit] = useState(rec.split.map(String))
  const [terms, setTerms] = useState(rec.termsUsed)
  const [parts, setParts] = useState(rec.parts.join('\n'))
  const [err, setErr] = useState('')
  const comps = LAYOUTS[layoutOf(preset)]
  const choose = (id) => {
    setPreset(id); setErr('')
    const p = PRESETS.find((x) => x.id === id)
    if (p) { setWeights(p.weights.map(String)); setSplit(p.split.map(String)) }
    else setWeights((w) => (w.length === 3 ? w : ['20', '50', '30']))
  }
  const go = (e) => {
    e.preventDefault()
    const m = weightError(weights) || (Number(weights[weights.length - 1]) > 0 ? weightError(split) : '')
    if (m) return setErr(m)
    if (!terms.length) return setErr(tr('Tick at least one term.'))
    const list = cleanParts(parts.split('\n'))
    if (list.length === 1) return setErr(tr('A subject in parts needs at least two parts. Leave the box empty for one record.'))
    onSave({ preset, weights: weights.map(Number), split: split.map(Number), termsUsed: terms, parts: list })
    onClose()
  }
  const box = (list, setList, i, label) => (
    <label className="field" key={label}><span className="field-label">{label} %</span>
      <input value={list[i]} inputMode="decimal" disabled={preset !== 'custom'} onChange={(e) => { setList(list.map((v, j) => (j === i ? e.target.value : v))); setErr('') }} />
    </label>
  )
  return (
    <Modal title={`${rec.subject}: ${tr('setup')}`} onClose={onClose} wide>
      <form onSubmit={go}>
        <label className="field"><span className="field-label">{tr('Version and weights')}</span>
          <select value={preset} onChange={(e) => choose(e.target.value)}>
            {presetsFor(grade).map((p) => <option key={p.id} value={p.id}>{p.label} ({p.weights.join('/')})</option>)}
            {!presetsFor(grade).some((p) => p.id === preset) && preset !== 'custom' && <option value={preset}>{PRESETS.find((p) => p.id === preset)?.label}</option>}
            <option value="custom">{tr('My own weights')}</option>
          </select>
        </label>
        {layoutOf(preset) !== layoutOf(rec.preset) && <p className="print-warn">{tr('This version has different columns. What you typed in the other version is kept and comes back if you switch back.')}</p>}
        <div className="ecr-weights">{comps.map((c, i) => box(weights, setWeights, i, c.short))}</div>
        <div className="ecr-weights">{EXAM_NAMES.map((n, i) => box(split, setSplit, i, `${n} ${tr('share of exams')}`))}</div>
        <fieldset className="ecr-checks"><legend className="field-label">{tr('Terms this subject runs')}</legend>
          {['1', '2', '3'].map((t) => <label key={t}><input type="checkbox" checked={terms.includes(t)} onChange={(e) => setTerms(['1', '2', '3'].filter((x) => (x === t ? e.target.checked : terms.includes(x))))} /> {tr(`Term ${t}`)}</label>)}
        </fieldset>
        <label className="field"><span className="field-label">{tr('Graded in parts (optional, one name per line)')}</span>
          <textarea className="paste" rows={3} value={parts} onChange={(e) => { setParts(e.target.value); setErr('') }} placeholder={MAPEH_GROUP.join('\n')} />
        </label>
        <p className="muted">{tr('For MAPEH or paired TLE. Each part has its own record; this subject then shows the average of the parts.')}</p>
        {err && <p className="error" role="alert">{tr(err)}</p>}
        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button type="submit" className="btn">{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}
