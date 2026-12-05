import { useMemo, useState } from 'react'
import Modal from './Modal.jsx'
import { Icon } from './Icons.jsx'
import { useT } from './LangContext.jsx'
import { cleanSettings, orderNames, keyOf, PRESETS, presetParts } from '../lib/consolidateSettings.js'

const GRADES = Array.from({ length: 12 }, (_, i) => String(i + 1))

// The gear of the Consolidated report: which subjects show and in what order, which grade levels show, and the component subjects
// (MAPEH = Music and Arts + Physical Education and Health; TLE / EPP = AFA, IA, Home Economics, ICT).
export default function ConsolidateSettingsDialog({ initial, subjects, onSave, onClose }) {
  const t = useT()
  const [d, setD] = useState(() => cleanSettings(initial))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (patch) => setD((x) => ({ ...x, ...patch }))

  // every row of the list: the subjects of the imported files and the component subjects, in the chosen order
  const names = useMemo(() => orderNames([...new Set([...subjects, ...d.groups.map((g) => g.name)])], d.order), [subjects, d.groups, d.order])
  const hidden = new Set(d.hidden.map(keyOf))
  const partOf = new Map(d.groups.filter((g) => !g.keep).flatMap((g) => g.parts.map((p) => [keyOf(p), g.name])))
  const isGroup = new Set(d.groups.map((g) => keyOf(g.name)))

  const move = (i, by) => {
    const to = i + by
    if (to < 0 || to >= names.length) return
    const next = [...names];[next[i], next[to]] = [next[to], next[i]]
    set({ order: next })
  }
  const toggleShow = (n) => set({ hidden: hidden.has(keyOf(n)) ? d.hidden.filter((h) => keyOf(h) !== keyOf(n)) : [...d.hidden, n] })

  const patchGroup = (id, patch) => set({ groups: d.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) })
  const addGroup = (name = '', parts = []) => set({ groups: [...d.groups, { id: `g${Date.now().toString(36)}`, name, parts, keep: false }] })
  const togglePart = (g, n) => patchGroup(g.id, { parts: g.parts.some((p) => keyOf(p) === keyOf(n)) ? g.parts.filter((p) => keyOf(p) !== keyOf(n)) : [...g.parts, n] })

  const save = async () => {
    setBusy(true); setError('')
    // a group with no name or no parts is dropped by cleanSettings; the list order keeps only names that are still there
    try { await onSave(cleanSettings({ ...d, order: names })) } catch { setError(t('The settings could not be saved. Try again.')); setBusy(false) }
  }

  return (
    <Modal title={t('Report settings')} onClose={busy ? () => {} : onClose} wide className="cs-set">
      <section className="cs-set-sec">
        <h4>{t('Subjects and their order')}</h4>
        <p className="muted">{t('Use the arrows to move a subject. Untick Show to leave it out of the all-subjects report.')}</p>
        {names.length === 0 ? <p className="muted">{t('Import files first; their subjects will be listed here.')}</p> : (
          <ol className="cs-set-list">
            {names.map((n, i) => (
              <li key={n} className={hidden.has(keyOf(n)) ? 'off' : ''}>
                <span className="cs-set-move">
                  <button type="button" className="icon-btn" aria-label={`${t('Move up')} ${n}`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={16} /></button>
                  <button type="button" className="icon-btn" aria-label={`${t('Move down')} ${n}`} disabled={i === names.length - 1} onClick={() => move(i, 1)}><Icon name="chevron" size={16} /></button>
                </span>
                <span className="cs-set-name">{n}{isGroup.has(keyOf(n)) && <span className="chip">{t('component group')}</span>}{partOf.has(keyOf(n)) && <span className="chip dim">{t('in')} {partOf.get(keyOf(n))}</span>}</span>
                <label className="check"><input type="checkbox" checked={!hidden.has(keyOf(n))} onChange={() => toggleShow(n)} /> {t('Show')}</label>
              </li>
            ))}
          </ol>
        )}
        <button type="button" className="btn secondary sm" onClick={() => set({ order: [] })}>{t('Sort A–Z')}</button>
      </section>

      <section className="cs-set-sec">
        <h4>{t('Grade levels shown')}</h4>
        <div className="cs-set-grades">
          <label className="field"><span className="field-label">{t('Lowest grade level')}</span>
            <select value={d.gradeMin} onChange={(e) => set({ gradeMin: e.target.value })}><option value="">{t('No limit')}</option>{GRADES.map((g) => <option key={g} value={g}>{t('Grade')} {g}</option>)}</select>
          </label>
          <label className="field"><span className="field-label">{t('Highest grade level')}</span>
            <select value={d.gradeMax} onChange={(e) => set({ gradeMax: e.target.value })}><option value="">{t('No limit')}</option>{GRADES.map((g) => <option key={g} value={g}>{t('Grade')} {g}</option>)}</select>
          </label>
        </div>
        <p className="muted">{t('Grades outside this range are left out of every tab and of the printed report.')}</p>
      </section>

      <section className="cs-set-sec">
        <h4>{t('Component subjects')}</h4>
        <p className="muted">{t('A component subject becomes one row. Its MPS is the average of its parts.')}</p>
        <div className="cs-set-presets">
          {PRESETS.map((p) => {
            const parts = presetParts(p, subjects)
            const have = d.groups.some((g) => keyOf(g.name) === keyOf(p.name))
            return (
              <button key={p.id} type="button" className="btn secondary sm" disabled={have || !parts.length} title={parts.length ? parts.join(' + ') : t('None of the imported subjects match.')} onClick={() => addGroup(p.name, parts)}>
                <Icon name="plus" size={14} /> {p.name}
              </button>
            )
          })}
          <button type="button" className="btn secondary sm" onClick={() => addGroup()}><Icon name="plus" size={14} /> {t('Other')}</button>
        </div>
        <p className="muted cs-set-ref">
          MAPEH = {t('Music and Arts')} + {t('Physical Education and Health')}. TLE (Grades 7–10) / EPP (Grades 4–6) = AFA ({t('Agri-Fishery Arts')}), IA ({t('Industrial Arts')}), {t('Home Economics')} ({t('called Family and Consumer Science in the MATATAG curriculum')}) {t('and')} ICT.
        </p>
        {d.groups.map((g) => (
          <div key={g.id} className="cs-set-group">
            <div className="cs-set-ghead">
              <label className="field"><span className="field-label">{t('Name')}</span><input value={g.name} maxLength={40} onChange={(e) => patchGroup(g.id, { name: e.target.value })} placeholder="MAPEH" /></label>
              <button type="button" className="btn secondary sm" onClick={() => set({ groups: d.groups.filter((x) => x.id !== g.id) })}><Icon name="trash" size={14} /> {t('Remove')}</button>
            </div>
            <div className="cs-set-parts" role="group" aria-label={t('Parts')}>
              {subjects.map((n) => <label key={n} className="check"><input type="checkbox" checked={g.parts.some((p) => keyOf(p) === keyOf(n))} onChange={() => togglePart(g, n)} /> {n}</label>)}
            </div>
            <label className="check"><input type="checkbox" checked={g.keep} onChange={(e) => patchGroup(g.id, { keep: e.target.checked })} /> {t('Also list the parts as their own rows')}</label>
          </div>
        ))}
      </section>

      {error && <p className="save-note warn" role="alert">{error}</p>}
      <div className="modal-foot">
        <button type="button" className="btn secondary" disabled={busy} onClick={() => setD(cleanSettings(null))}>{t('Reset')}</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="btn" disabled={busy} onClick={save}>{busy ? t('Saving…') : t('Save')}</button>
      </div>
    </Modal>
  )
}
