import { useState } from 'react'
import Modal from './Modal.jsx'
import Combobox from './Combobox.jsx'
import { useT } from './LangContext.jsx'
import { MONTH_NAMES, schoolYearMonths } from '../lib/attendance.js'
import { KINDS, KIND_NAMES, REASON_OPTIONS, dateOf, dayCount, setupError, splitDate } from '../lib/attendanceSetup.js'
import './attendanceSetupDialogs.css'

// A month and a day, no year: the year follows from the school year (June to March). value / onChange use 'YYYY-MM-DD' ('' = not set).
function MonthDay({ label, value, months, onChange, optional = false }) {
  const tr = useT()
  const { month, d } = splitDate(value)
  const set = (m, day) => { const mm = m || ''; onChange(mm && day ? dateOf(mm, Math.min(Number(day), dayCount(mm))) : '') }
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="asd-md">
        <select aria-label={`${label}: ${tr('Month')}`} value={month} onChange={(e) => set(e.target.value, d || 1)}>
          {(optional || !month) && <option value="">{optional ? tr('Not set') : tr('Choose...')}</option>}
          {months.map((m) => <option key={m} value={m}>{tr(MONTH_NAMES[Number(m.slice(5)) - 1])}</option>)}
        </select>
        <select aria-label={`${label}: ${tr('Day')}`} value={d || ''} disabled={!month} onChange={(e) => set(month, e.target.value)}>
          {Array.from({ length: month ? dayCount(month) : 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
      </div>
    </div>
  )
}

// The gear of the Attendance page: when classes begin and end, and when Term 2 begins.
export function AttendanceSetupDialog({ year, initial, onSave, onClose }) {
  const tr = useT()
  const months = schoolYearMonths(year)
  const [s, setS] = useState(initial)
  const [busy, setBusy] = useState(false)
  const err = setupError(s)
  const save = async () => { if (err || busy) return; setBusy(true); try { await onSave(s) } finally { setBusy(false) } }
  return (
    <Modal title={tr('Attendance settings')} onClose={onClose}>
      <MonthDay label={tr('Beginning of school year')} value={s.start} months={months} onChange={(v) => setS({ ...s, start: v })} />
      <MonthDay label={tr('End of school year')} value={s.end} months={months} onChange={(v) => setS({ ...s, end: v })} />
      <MonthDay label={tr('Term 2 start')} value={s.term2} months={months} optional onChange={(v) => setS({ ...s, term2: v })} />
      <p className="muted">{tr('Days before the first day of classes and after the last day are not school days.')}</p>
      {err && <p className="error" role="alert">{tr(err)}</p>}
      <div className="modal-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
        <button type="button" className="btn" disabled={!!err || busy} onClick={save}>{tr('Save')}</button>
      </div>
    </Modal>
  )
}

// Tap a learner's name: transferred out, transferred in, or dropped out, with the date (month and day) and the reason.
export function LearnerStatusDialog({ name, year, initial, onSave, onClose }) {
  const tr = useT()
  const months = schoolYearMonths(year)
  const [kind, setKind] = useState(initial?.kind || '')
  const [date, setDate] = useState(initial?.date || '')
  const [reason, setReason] = useState(initial?.reason || '')
  const [busy, setBusy] = useState(false)
  const err = kind && !date ? 'Choose the month and the day.' : ''
  const go = async (value) => { if (busy) return; setBusy(true); try { await onSave(value) } finally { setBusy(false) } }
  return (
    <Modal title={name} onClose={onClose}>
      <div className="field">
        <span className="field-label">{tr('Status')}</span>
        <div className="seg asd-kind" role="group" aria-label={tr('Status')}>
          <button type="button" className={!kind ? 'on' : ''} aria-pressed={!kind} onClick={() => setKind('')}>{tr('Enrolled')}</button>
          {KINDS.map((k) => <button type="button" key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{tr(KIND_NAMES[k])}</button>)}
        </div>
      </div>
      {kind && (
        <>
          <MonthDay label={tr('Date')} value={date} months={months} onChange={setDate} />
          {kind === 'drop' ? (
            <div className="field asd-reason"><label className="field-label" htmlFor="asd-reason">{tr('Reason')}</label>
              <Combobox id="asd-reason" value={reason} options={REASON_OPTIONS} allowFree limit={60} placeholder={tr('Choose a reason or type your own')}
                onPick={(o) => setReason(o.label)} onText={setReason} onClear={() => setReason('')} />
            </div>
          ) : (
            <label className="field"><span className="field-label">{tr('Reason')}</span>
              <input type="text" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <p className="muted">{tr(kind === 'in' ? 'Days before this date do not count for this learner.' : 'From this date on, days do not count for this learner.')}</p>
        </>
      )}
      {err && <p className="error" role="alert">{tr(err)}</p>}
      <div className="modal-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
        <button type="button" className="btn" disabled={!!err || busy} onClick={() => go(kind ? { kind, date, reason: reason.trim() } : null)}>{tr('Save')}</button>
      </div>
    </Modal>
  )
}
