import { useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { SEXES, emptyLearner, learnerError } from '../lib/classes.js'

// Add or edit one learner. "Save and add another" keeps the pop-up open for fast typing.
export default function LearnerDialog({ initial, others, onSave, onClose }) {
  const t = useT()
  const [l, setL] = useState(initial)
  const [err, setErr] = useState('')
  const [added, setAdded] = useState(0)
  const first = useRef(null)
  const isNew = !initial.id
  const set = (k) => (e) => { setL({ ...l, [k]: e.target.value }); setErr('') }

  const save = async (again) => {
    const m = learnerError(l, others)
    if (m) return setErr(m)
    await onSave(l)
    if (again) {
      setAdded((n) => n + 1)
      setL(emptyLearner(initial.classId))
      first.current?.focus()
    } else onClose()
  }

  return (
    <Modal title={isNew ? t('Add learner') : t('Edit learner')} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save(false) }}>
        <div className="grid2">
          <label className="field"><span className="field-label">{t('Last name')} <b>*</b></span>
            <input ref={first} value={l.lastName} onChange={set('lastName')} autoFocus autoComplete="off" />
          </label>
          <label className="field"><span className="field-label">{t('First name')} <b>*</b></span>
            <input value={l.firstName} onChange={set('firstName')} autoComplete="off" />
          </label>
          <label className="field"><span className="field-label">{t('Middle name')}</span>
            <input value={l.middleName} onChange={set('middleName')} autoComplete="off" />
          </label>
          <label className="field"><span className="field-label">{t('Sex')}</span>
            <select value={l.sex} onChange={set('sex')}>
              <option value="">{t('Not set')}</option>
              {SEXES.map((s) => <option key={s.value} value={s.value}>{t(s.label)}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">{t('Ethnicity')}</span>
            <input value={l.ethnicity || ''} onChange={set('ethnicity')} placeholder={t('Leave blank if none')} autoComplete="off" maxLength={60} />
          </label>
        </div>
        <label className="field" style={{ marginTop: 14 }}><span className="field-label">{t('LRN (12 digits, optional)')}</span>
          <input value={l.lrn} onChange={set('lrn')} inputMode="numeric" autoComplete="off" />
        </label>
        <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>{t('This is kept only in this class record, on this computer, so you can make your class lists, attendance and reports. Ethnicity and LRN are optional: leave them blank unless your school needs them. Enter only what you are allowed to keep.')}</p>
        {err && <p className="error" role="alert">{t(err)}</p>}
        {added > 0 && <p className="muted" role="status">{added} {t('added so far.')}</p>}
        <div className="modal-foot">
          <button type="button" className="btn secondary" onClick={onClose}>{added ? t('Done') : t('Cancel')}</button>
          {isNew && <button type="button" className="btn secondary" onClick={() => save(true)}>{t('Save and add another')}</button>}
          <button type="submit" className="btn">{isNew ? t('Add learner') : t('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}
