import { useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { Icon } from '../components/Icons.jsx'
import Modal from '../components/Modal.jsx'
import LegalCard from '../components/LegalCard.jsx'
import { getMeta, setMeta } from '../db/db.js'
import { cleanPass, DEFAULT_PASS } from '../lib/mps.js'
import { MODES, DEPED_ROWS, rowProblems, sortRows, transmute, cleanGradeSettings } from '../lib/transmute.js'
import { loadGradeSettings, saveGradeSettings } from '../lib/gradeStore.js'
import { TEMPLATE_GRADES, templateGroups, MAPEH_PARTS, cleanMine, parseMine, mineFor, removeMine } from '../lib/subjects.js'
import { useLang } from '../components/LangContext.jsx'
import EffectsCard from '../components/EffectsCard.jsx'
import UpdatesCard from '../components/UpdatesCard.jsx'
import './settingsPage.css'

// Settings (s28): how a percentage becomes a grade, and the passing mark used by every report.
export default function SettingsPage({ onGo, update }) {
  const { t } = useLang()
  const tr = t
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [mode, setMode] = useState('deped')
  const [custom, setCustom] = useState(() => DEPED_ROWS.map(([a, b]) => [String(a), String(b)]))
  const [tryText, setTryText] = useState('')
  const [passText, setPassText] = useState(String(DEFAULT_PASS))
  const [saved, setSaved] = useState('')
  const [askReset, setAskReset] = useState(false)
  const lastGood = useRef(DEPED_ROWS)
  const depedBox = useRef(null)
  const mineBox = useRef(null)
  const [tplGrade, setTplGrade] = useState(7)
  const [ticks, setTicks] = useState({})
  const [mineMap, setMineMap] = useState({})

  useEffect(() => {
    loadGradeSettings().then((s) => { lastGood.current = s.rows; setMode(s.mode); setCustom(s.rows.map(([a, b]) => [String(a), String(b)])) }).catch(() => {})
    getMeta('mySubjects').then((v) => setMineMap(parseMine(v))).catch(() => {})
    getMeta('passPct').then((v) => { if (v) setPassText(String(v)) }).catch(() => {})
  }, [])

  const problems = useMemo(() => rowProblems(custom), [custom])
  const asked = Number(tryText.replace(',', '.'))
  const triedDeped = tryText.trim() === '' ? null : transmute(asked, { mode: 'deped' })
  const triedMine = tryText.trim() === '' || problems.length ? null : transmute(asked, { mode: 'custom', rows: custom })
  // A row of my table is marked when DepEd starts that grade at a different percent (or does not give that grade).
  const depedFrom = useMemo(() => new Map(DEPED_ROWS.map(([a, b]) => [b, a])), [])
  const differs = ([a, b]) => a.trim() !== '' && b.trim() !== '' && depedFrom.get(Number(b.replace(',', '.'))) !== Number(a.replace(',', '.'))
  // The two tables scroll together, so the rows can be read across.
  const follow = (from, to) => () => { if (to.current && Math.abs(to.current.scrollTop - from.current.scrollTop) > 1) to.current.scrollTop = from.current.scrollTop }

  const flash = (t) => { setSaved(t); setTimeout(() => setSaved(''), 2000) }
  const persist = (nextMode, nextRows) => {
    const bad = rowProblems(nextRows).length > 0
    if (nextMode === 'custom' && bad) return
    if (!bad) lastGood.current = nextRows
    saveGradeSettings({ mode: nextMode, rows: lastGood.current }).then(() => flash('Saved')).catch(() => flash('Could not save'))
  }
  const keepRows = (next) => { setCustom(next); if (!rowProblems(next).length) persist(mode, next) }
  const pickMode = (m) => { setMode(m); persist(m, custom) }
  const edit = (i, j, v) => keepRows(custom.map((r, k) => (k === i ? (j === 0 ? [v, r[1]] : [r[0], v]) : r)))
  const add = () => setCustom([...custom, ['', '']])
  const del = (i) => keepRows(custom.filter((_, k) => k !== i))
  const startFromDeped = () => { keepRows(DEPED_ROWS.map(([a, b]) => [String(a), String(b)])); setAskReset(false) }
  // Ask first only when there are edits to lose.
  const isDeped = custom.length === DEPED_ROWS.length && custom.every(([a, b], i) => a === String(DEPED_ROWS[i][0]) && b === String(DEPED_ROWS[i][1]))
  const resetToDeped = () => (isDeped ? startFromDeped() : setAskReset(true))
  const sortNow = () => keepRows(sortRows(custom).map(([a, b]) => [String(a), String(b)]))
  const groups = useMemo(() => templateGroups(tplGrade), [tplGrade])
  const mine = mineFor(mineMap, tplGrade)
  const storeMine = (next) => { setMineMap(next); setMeta('mySubjects', JSON.stringify(next)).then(() => flash('Saved')).catch(() => flash('Could not save')) }
  const saveMine = (list) => storeMine({ ...mineMap, [String(tplGrade)]: cleanMine(list) })
  const pickGrade = (g) => { setTplGrade(g); setTicks({}) }
  const tick = (s) => setTicks((t) => ({ ...t, [s]: !t[s] }))
  const tickAll = () => setTicks(Object.fromEntries(groups.flatMap((g) => g.items).map((s) => [s, true])))
  const useTicked = () => { saveMine([...(mineMap[String(tplGrade)] || []), ...Object.keys(ticks).filter((k) => ticks[k])]); setTicks({}) }
  const savePass = () => { const v = cleanPass(passText); setPassText(String(v)); setMeta('passPct', String(v)).then(() => flash('Saved')).catch(() => {}) }

  return (
    <section className="page">
      <PageHeader id="settings" onGo={onGo} aside={saved ? <span className="chip good"><Icon name="tick" size={12} /> {t(saved)}</span> : null} />

      <div className="card">
        <h3 className="st-title">{t('Quick template: my subjects')}</h3>
        <p className="muted">{t('Pick a grade level, tick the subjects you teach and press Use these. They come first in the Subject box for classes of that grade level. Subjects follow the three-term curriculum (Grades 2 to 10) and the Strengthened SHS (Grades 11 and 12).')}</p>
        <div className="st-seg st-grades" role="radiogroup" aria-label={t('Grade level')}>
          {TEMPLATE_GRADES.map((g) => (
            <button key={g} type="button" role="radio" aria-checked={tplGrade === g} className={tplGrade === g ? 'on' : ''} onClick={() => pickGrade(g)}>{g}</button>
          ))}
        </div>
        {groups.map((g) => (
          <div key={g.group} className="st-group">
            <div className="st-group-name">{g.group}</div>
            <div className="st-chips">
              {g.items.map((s) => <button key={s} type="button" aria-pressed={!!ticks[s]} className={`st-chip ${ticks[s] ? 'on' : ''}`} onClick={() => tick(s)}>{s}</button>)}
            </div>
          </div>
        ))}
        {tplGrade >= 4 && tplGrade <= 10 && <p className="muted">{fmt('MAPEH is graded by its parts: {list}. You can type a part as the subject too.', { list: MAPEH_PARTS.join(', ') })}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={useTicked} disabled={!Object.values(ticks).some(Boolean)}>{t('Use these')}</button>
          <button type="button" className="btn secondary" onClick={tickAll}>{t('Tick all')}</button>
          <button type="button" className="btn secondary" onClick={() => setTicks({})}>{t('Clear ticks')}</button>
        </div>
        <div className="st-group-name">{fmt('My subjects for Grade {n}', { n: tplGrade })}</div>
        <div className="st-chips">
          {mine.length === 0 && <span className="muted">{t('None yet. The Subject box then shows all subjects of this grade level.')}</span>}
          {mine.map((s) => <span key={s} className="st-chip mine">{s}<button type="button" aria-label={fmt('Remove {s}', { s })} onClick={() => storeMine(removeMine(mineMap, tplGrade, s))}><Icon name="close" size={12} /></button></span>)}
        </div>
      </div>

      <div className="card">
        <h3 className="st-title">{t('Grade transmutation')}</h3>
        <p className="muted">{t('Turns a percentage score into a grade. It shows as a Grade column on Test results (class result, Excel CSV and result slips). The percent and level stay as they are.')}</p>
        <div className="st-seg" role="radiogroup" aria-label={t('Grade mode')}>
          {MODES.map((m) => (
            <button key={m.value} type="button" role="radio" aria-checked={mode === m.value} className={mode === m.value ? 'on' : ''} onClick={() => pickMode(m.value)}>{t(m.label)}</button>
          ))}
        </div>

        {mode !== 'off' && (
          <>
            <div className="st-try">
              <label className="field"><span className="field-label">{t('Try a percent')}</span>
                <input type="text" inputMode="decimal" value={tryText} placeholder={t('e.g. 62.5')} onChange={(e) => setTryText(e.target.value)} />
              </label>
              <div className={`st-out ${mode === 'deped' ? 'on' : ''}`} aria-live="polite">{t('DepEd table')}: <b>{triedDeped ?? '-'}</b></div>
              <div className={`st-out ${mode === 'custom' ? 'on' : ''}`} aria-live="polite">{t('My own table')}: <b>{triedMine ?? '-'}</b></div>
            </div>

            <div className="st-compare">
              <section className={`st-side ${mode === 'deped' ? 'on' : ''}`} aria-label={t('DepEd table')}>
                <div className="st-side-head"><h4>{t('DepEd table')}</h4>{mode === 'deped' && <span className="chip good">{t('In use')}</span>}</div>
                <p className="muted">{t('DepEd adjusted table (DepEd Order 15, s. 2026) for SY 2026-2027. Each row covers its "From %" up to the next row. From SY 2027-2028 the percent is only rounded, lowest grade 60.')}</p>
                <div className="table-wrap st-wrap" ref={depedBox} onScroll={follow(depedBox, mineBox)}>
                  <table className="table st-grid"><thead><tr><th>{t('From %')}</th><th>{t('Grade')}</th></tr></thead>
                    <tbody>{DEPED_ROWS.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
                </div>
              </section>

              <section className={`st-side ${mode === 'custom' ? 'on' : ''}`} aria-label={t('My own table')}>
                <div className="st-side-head"><h4>{t('My own table')}</h4>{mode === 'custom' && <span className="chip good">{t('In use')}</span>}</div>
                <p className="muted">{t('Your own table. A row starts at "From %" and runs up to the next row\'s "From %". One row must start at 0. Changes save when the table is valid.')} {t('Shaded rows differ from the DepEd table.')}</p>
                <div className="table-wrap st-wrap" ref={mineBox} onScroll={follow(mineBox, depedBox)}>
                  <table className="table st-grid st-edit"><thead><tr><th>{t('From %')}</th><th>{t('Grade')}</th><th /></tr></thead>
                    <tbody>{custom.map((r, i) => (
                      <tr key={i} className={differs(r) ? 'diff' : ''}>
                        <td><input type="text" inputMode="decimal" aria-label={fmt('From percent, row {n}', { n: i + 1 })} value={r[0]} onChange={(e) => edit(i, 0, e.target.value)} /></td>
                        <td><input type="text" inputMode="decimal" aria-label={fmt('Grade, row {n}', { n: i + 1 })} value={r[1]} onChange={(e) => edit(i, 1, e.target.value)} /></td>
                        <td><button type="button" className="icon-btn st-del" title={fmt('Remove row {n}', { n: i + 1 })} aria-label={fmt('Remove row {n}', { n: i + 1 })} onClick={() => del(i)}><Icon name="trash" size={16} /></button></td>
                      </tr>
                    ))}</tbody></table>
                </div>
              </section>
            </div>
            {problems.length > 0 && <div className="st-problem" role="alert">{problems.map((p) => <p key={p}>{t(p)}</p>)}<p>{t('Not saved yet, so reports use the last good table.')}</p></div>}
            <div className="actions st-table-actions">
              <button type="button" className="btn" onClick={add}><Icon name="plus" size={16} /> {t('Add row')}</button>
              <button type="button" className="btn secondary" onClick={sortNow}>{t('Sort high to low')}</button>
              <button type="button" className="btn secondary" onClick={resetToDeped}>{t('Reset to DepEd table')}</button>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h3 className="st-title">{t('Passing mark')}</h3>
        <p className="muted">{t('Used by MPS and levels, Competencies and Test results (the same saved box on each of those pages). Raw percentage, before transmutation.')}</p>
        <label className="field st-pass"><span className="field-label">{t('Passing mark (%)')}</span>
          <input type="text" inputMode="decimal" value={passText} onChange={(e) => setPassText(e.target.value)} onBlur={savePass} />
        </label>
      </div>

      <EffectsCard />

      {update && <UpdatesCard update={update} />}

      <LegalCard />

      {askReset && (
        <Modal title={t('Reset to DepEd table')} onClose={() => setAskReset(false)}>
          <p>{t('This replaces your own table with the DepEd table. Your changes to the rows will be lost.')}</p>
          <div className="actions">
            <button type="button" className="btn danger" onClick={startFromDeped}>{t('Reset to DepEd table')}</button>
            <button type="button" className="btn secondary" onClick={() => setAskReset(false)}>{t('Cancel')}</button>
          </div>
        </Modal>
      )}

      <p className="muted">{t('Printed sheets, printed reports, Excel and CSV files stay in English.')}</p>
    </section>
  )
}
