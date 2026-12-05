import { useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import IconBtn from './IconBtn.jsx'
import { makeTemplate, putTemplate, hasTemplate, templateStats, MAX_TEMPLATES } from '../lib/testTemplates.js'
import { testName } from '../lib/tests.js'

// Test templates: save the test being edited as a template, or start a new test from one. Saved on this device for every school year.
export default function TemplatesDialog({ test, stem = '', templates, canUse = true, onSave, onUse, onClose }) {
  const tr = useT()
  const [name, setName] = useState(test ? stem || testName(test) : '')
  const [withKey, setWithKey] = useState(false)
  const [ask, setAsk] = useState('') // id waiting for "Delete" confirmation
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const replaces = hasTemplate(templates, name)

  const save = async () => {
    const tpl = test && makeTemplate(test, name, { withKey })
    if (!tpl) { setMsg('Type a name for the template.'); return }
    const next = putTemplate(templates, tpl)
    if (!next) { setMsg('You have the most templates you can keep. Delete one first.'); return }
    setBusy(true)
    try { await onSave(next); setMsg(replaces ? 'Template replaced.' : 'Template saved.') } catch { setMsg('Could not save. Try again.') }
    setBusy(false)
  }
  const remove = async (id) => {
    setBusy(true)
    try { await onSave(templates.filter((x) => x.id !== id)); setAsk(''); setMsg('') } catch { setMsg('Could not save. Try again.') }
    setBusy(false)
  }

  return (
    <Modal title={tr('Test templates')} onClose={onClose} wide>
      <p className="muted">{tr('A template keeps the shape of a test: parts, sets, competencies and, if you want, the answer key. It is the same in every school year. The class and term are chosen on each new test.')}</p>

      {test && (
        <div className="tpl-save">
          <h4 className="tos-h">{tr('Save this test as a template')}</h4>
          <div className="tpl-save-row">
            <label className="field"><span className="field-label">{tr('Template name')}</span>
              <input value={name} onChange={(e) => { setName(e.target.value); setMsg('') }} onKeyDown={(e) => { if (e.key === 'Enter') save() }} maxLength={80} autoComplete="off" />
            </label>
            <button type="button" className="btn" disabled={busy || !name.trim()} onClick={save}>{tr(replaces ? 'Replace template' : 'Save template')}</button>
          </div>
          <label className="check"><input type="checkbox" checked={withKey} onChange={(e) => setWithKey(e.target.checked)} /> {tr('Also keep the answer key')}</label>
          {replaces && <p className="muted tpl-note">{tr('A template with this name exists. Saving replaces it.')}</p>}
          <p className="muted save-note" role="status">{msg ? tr(msg) : ''}</p>
        </div>
      )}

      <h4 className="tos-h">{tr('Your templates')} <span className="muted">({templates.length} {tr('of')} {MAX_TEMPLATES})</span></h4>
      {templates.length === 0 ? (
        <p className="muted">{tr('No templates yet. Save a test as a template and it shows here.')}</p>
      ) : (
        <ul className="tpl-list">
          {templates.map((x) => {
            const s = templateStats(x)
            return (
              <li className="tpl-item" key={x.id}>
                <div className="tpl-info">
                  <strong>{x.name}</strong>
                  <span className="muted">{s.parts} {tr(s.parts === 1 ? 'part' : 'parts')} · {s.items} {tr(s.items === 1 ? 'item' : 'items')} · {s.competencies} {tr(s.competencies === 1 ? 'competency' : 'competencies')}{s.hasKey ? ` · ${tr('with answer key')}` : ''}{s.hasSheet ? ` · ${tr('with imported answer sheet')}` : ''}{x.subject ? ` · ${x.subject}` : ''}</span>
                </div>
                <div className="tpl-actions">
                  <IconBtn icon="arrow" variant="gold" label={canUse ? tr('Use') : tr('This school year is archived.')} disabled={!canUse} onClick={() => onUse(x)} />
                  {ask === x.id ? (
                    <>
                      <button type="button" className="btn danger" disabled={busy} onClick={() => remove(x.id)}>{tr('Yes, delete')}</button>
                      <button type="button" className="btn secondary" onClick={() => setAsk('')}>{tr('Cancel')}</button>
                    </>
                  ) : <IconBtn icon="trash" variant="danger" label={tr('Delete')} onClick={() => setAsk(x.id)} />}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <div className="modal-foot"><button type="button" className="btn secondary" onClick={onClose}>{tr('Close')}</button></div>
    </Modal>
  )
}
