import { useEffect, useMemo, useState } from 'react'
import { useT } from './LangContext.jsx'
import { listRecords } from '../lib/ecrStore.js'
import { listTests } from '../lib/testStore.js'
import { listScores } from '../lib/scoreStore.js'
import { cleanRecord, ECR_TERMS } from '../lib/ecr.js'
import { recordColumns, recordFrequency } from '../lib/trBuilderRecord.js'
import { BUILD_MAX } from '../lib/trBuilder.js'

// builder S5: choose a subject, term and column of the class record; "Use as Freq." gives the counts to the Builder.
export default function BuilderRecordBar({ cls, year, learners, disabled, onUse }) {
  const tr = useT()
  const [data, setData] = useState(null)
  const [subject, setSubject] = useState('')
  const [term, setTerm] = useState(ECR_TERMS[0])
  const [colId, setColId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setData(null); setSubject(''); setColId(''); setError('')
    ;(async () => {
      const [rows, tests] = await Promise.all([listRecords(cls.id), listTests(year)])
      const mine = tests.filter((t) => t.classId === cls.id)
      const scores = (await Promise.all(mine.map((t) => listScores(t.id)))).flat()
      const records = rows.map((r) => cleanRecord(r, { classId: cls.id, subject: r.subject, grade: cls.grade }))
      if (live) setData({ records, testsById: new Map(mine.map((t) => [t.id, t])), scoreBy: new Map(scores.map((s) => [`${s.testId}|${s.learnerId}`, s])) })
    })().catch(() => { if (live) setError(tr('The class record could not be read. Try again.')) })
    return () => { live = false }
  }, [cls.id, cls.grade, year]) // eslint-disable-line react-hooks/exhaustive-deps

  const rec = data?.records.find((r) => r.subject === subject) || null
  const columns = useMemo(() => (rec ? recordColumns(rec, term, data.testsById) : []), [rec, term, data])
  const column = columns.find((c) => c.id === colId) || null

  const use = () => {
    setError('')
    const f = recordFrequency({ rec, term, column, learners, testsById: data.testsById, scoreBy: data.scoreBy })
    if (f.hp < 1 || f.hp > BUILD_MAX) { setError(tr('The highest score of this column is more than the Builder takes.')); return }
    if (!f.counted) { setError(tr('This column has no saved score yet.')); return }
    onUse(f, { subject, term, key: column.id })
  }

  if (error && !data) return <p className="print-warn">{error}</p>
  if (!data) return null
  if (!data.records.length) return <p className="muted bd-help">{tr('This class has no class record yet, so there are no saved scores to use.')}</p>
  return (
    <>
      <div className="bd-bar">
        <label className="field bd-pick"><span className="field-label">{tr('Subject in the class record')}</span>
          <select value={subject} disabled={disabled} onChange={(e) => { setSubject(e.target.value); setColId(''); setError('') }}>
            <option value="">{tr('Choose…')}</option>
            {data.records.map((r) => <option key={r.subject} value={r.subject}>{r.subject}</option>)}
          </select>
        </label>
        <label className="field bd-hp"><span className="field-label">{tr('Term')}</span>
          <select value={term} disabled={disabled} onChange={(e) => { setTerm(e.target.value); setColId(''); setError('') }}>
            {ECR_TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="field bd-pick"><span className="field-label">{tr('Score column')}</span>
          <select value={colId} disabled={disabled || !rec} onChange={(e) => { setColId(e.target.value); setError('') }}>
            <option value="">{rec && !columns.length ? tr('No column set up in this term') : tr('Choose…')}</option>
            {columns.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <button type="button" className="btn secondary" disabled={disabled || !column} onClick={use}>{tr('Use as Freq.')}</button>
      </div>
      {error && <p className="print-warn" role="alert">{error}</p>}
    </>
  )
}
