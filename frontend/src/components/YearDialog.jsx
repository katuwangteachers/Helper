import { useMemo, useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { createYear, labelProblem, suggestLabel, yearByLabel, CARRY_MODES, YearError } from '../lib/years.js'
import './yearsUi.css'

const CARRY_TEXT = {
  none: ['Start empty', 'No classes yet. You add them again.'],
  classes: ['Copy the classes', 'Same sections and the teacher name. Learners, tests and scores are not copied.'],
  promote: ['Copy classes and learners one grade up', 'Learners move to the next grade. Grade 12 is not carried. Tests and scores are not copied.'],
}

// "Create database for 2026-2027": makes the year file, or opens it when the label already exists. The year then becomes the current one.
export default function YearDialog({ state, profileYear, onDone, onClose }) {
  const t = useT()
  const years = state?.years || []
  const [label, setLabel] = useState(() => suggestLabel(years, profileYear))
  const [carry, setCarry] = useState('none')
  const [from, setFrom] = useState(() => state?.currentId ?? years[0]?.id ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const exists = yearByLabel(state, label.trim())
  const problem = label.trim() ? labelProblem(label) : null
  const canCarry = years.length > 0 && !exists
  const ready = !problem && label.trim() && !busy && (carry === 'none' || !canCarry || from != null)
  const modes = useMemo(() => (canCarry ? CARRY_MODES : ['none']), [canCarry])

  const submit = async () => {
    if (!ready) return
    setBusy(true); setError('')
    try {
      const mode = canCarry ? carry : 'none'
      const out = await createYear({ label: label.trim(), carry: mode, carryFrom: from })
      await onDone(out)
    } catch (e) {
      setError(e instanceof YearError ? t(e.message) : t('Something went wrong.'))
      setBusy(false)
    }
  }

  return (
    <Modal title={t('School year database')} onClose={busy ? () => {} : onClose}>
      <div className="year-form">
        <label className="field">
          <span className="field-label">{t('School year')}</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} autoComplete="off" inputMode="numeric" placeholder="2026-2027" maxLength={9} />
        </label>
        {problem && <div className="year-note error" role="alert">{t(problem)}</div>}
        {exists && <div className="year-note">{t('This school year already has a database. It will be opened.')}</div>}
        {canCarry && !problem && (
          <>
            <div className="year-radios" role="radiogroup" aria-label={t('Carry over')}>
              {modes.map((m) => (
                <label key={m} className={carry === m ? 'on' : ''}>
                  <input type="radio" name="carry" checked={carry === m} onChange={() => setCarry(m)} />
                  <span>{t(CARRY_TEXT[m][0])}<small>{t(CARRY_TEXT[m][1])}</small></span>
                </label>
              ))}
            </div>
            {carry !== 'none' && (
              <label className="field">
                <span className="field-label">{t('Carry over from')}</span>
                <select value={from ?? ''} onChange={(e) => setFrom(Number(e.target.value))}>
                  {years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                </select>
              </label>
            )}
          </>
        )}
        {error && <div className="year-note error" role="alert">{error}</div>}
        <div className="year-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          <button type="button" className="btn" onClick={submit} disabled={!ready}>
            {exists ? t('Open school year') : t('Create database')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
