import { useMemo, useRef, useState } from 'react'
import Modal from '../../components/Modal.jsx'
import { useT } from '../../components/LangContext.jsx'
import { MAX_ITEMS, MAX_ITEM_LEN, duplicateCount, makeItems, numberTexts, removeDuplicates } from './items.js'
import { MAX_NAME, itemsToSaved } from './store.js'
import { IMPORT_EXT, importFile } from './importList.js'

// Pop-up to edit the chosen list. `src` is the resolved source (lists/source.js).
//   saved   : name + items, Save / Delete
//   quick   : items, Use (kept while the page is open) or Save as a list
//   class   : the names are read live and cannot be typed here; they can be switched off, or copied into a saved list
//   numbers : from and to
// Every kind: switch single items off. Nothing here writes to the database; the page does, through onSave / onDelete / onUse.
export default function ListEditor({ src, onClose, onUse, onSave, onDelete, error }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const kind = src.kind
  const [name, setName] = useState(kind === 'saved' ? src.label : '')
  const [text, setText] = useState(src.texts.join('\n'))
  const [off, setOff] = useState(src.off)
  const [a, setA] = useState(1)
  const [b, setB] = useState(30)
  const [sure, setSure] = useState(false)
  const [note, setNote] = useState({ text: '', bad: false })
  const fileRef = useRef(null)

  const texts = useMemo(() => {
    if (kind === 'numbers') return numberTexts(a, b)
    return { texts: kind === 'class' ? src.texts : text.split(/\r?\n/), error: '' }
  }, [kind, a, b, text, src.texts])
  const made = useMemo(() => makeItems(texts.texts, off.map((i) => `i${i + 1}`)), [texts, off])
  const items = made.items
  const dups = duplicateCount(items)
  const on = items.filter((i) => i.on).length
  const toggle = (i) => setOff((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i].sort((x, y) => x - y)))
  const result = () => itemsToSaved(items)
  const cleanDups = () => { const r = removeDuplicates(items); const s = itemsToSaved(r.items); setText(s.texts.join('\n')); setOff(s.off) }
  // Import: the first column of a .txt, .csv or .xlsx is added after the lines already typed.
  const pickFile = async (e) => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!f) return
    const r = await importFile(f)
    if (r.error) { setNote({ text: tr(r.error), bad: true }); return }
    setText((t) => [t.trim() ? t.replace(/\s+$/, '') : '', ...r.texts].filter((x, i) => i > 0 || x).join('\n'))
    setNote({ text: fmt(r.cut ? '{n} items added from the file (only the first {max} fit).' : '{n} items added from the file.', { n: r.texts.length, max: MAX_ITEMS }), bad: false })
  }
  const canSave = name.trim() && items.length > 0 && !texts.error
  const title = kind === 'saved' ? tr('Edit saved list') : kind === 'class' ? tr('Class list') : kind === 'numbers' ? tr('Numbers') : tr('Quick list')

  return (
    <Modal title={title} onClose={onClose} wide className="picker-editor">
      {kind === 'class' && <p className="muted">{tr('The names come from the class and cannot be typed here. Switch a name off to leave it out, or save a copy as your own list.')}</p>}
      {kind !== 'numbers' && (
        <div className="field">
          <label className="field-label" htmlFor="picker-name">{kind === 'saved' ? tr('Name') : tr('Name (needed to save)')}</label>
          <input id="picker-name" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
      {kind === 'numbers' ? (
        <div className="picker-numbers">
          <div className="field"><label className="field-label" htmlFor="picker-a">{tr('From')}</label><input id="picker-a" type="number" value={a} onChange={(e) => setA(e.target.value)} /></div>
          <div className="field"><label className="field-label" htmlFor="picker-b">{tr('To')}</label><input id="picker-b" type="number" value={b} onChange={(e) => setB(e.target.value)} /></div>
        </div>
      ) : (
        <div className="field">
          <label className="field-label" htmlFor="picker-text">{tr('Items, one on each line')}</label>
          <textarea id="picker-text" className="picker-text" rows={8} value={text} readOnly={kind === 'class'} onChange={(e) => setText(e.target.value)} />
          <div className="picker-import">
            <input ref={fileRef} type="file" accept={IMPORT_EXT.join(',')} className="picker-file" aria-label={tr('Import a file')} tabIndex={-1} onChange={pickFile} />
            <button type="button" className="btn secondary" onClick={() => fileRef.current && fileRef.current.click()}>{tr('Import from a file')}</button>
            <span className="muted picker-hint">{tr('A .txt, .csv or .xlsx file. The first column is used.')}</span>
          </div>
          {note.text && <p className={note.bad ? 'picker-warn' : 'muted'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>}
          <span className="muted picker-hint">{fmt('Up to {a} items of {b} characters. Paste a column from a spreadsheet if you like.', { a: MAX_ITEMS, b: MAX_ITEM_LEN })}</span>
        </div>
      )}
      {(texts.error || made.over || error) && <p className="picker-warn" role="alert">{tr(texts.error || (made.over ? `Only the first ${MAX_ITEMS} items are used.` : error))}</p>}
      <div className="picker-count">
        <strong>{fmt(items.length === 1 ? '{n} item' : '{n} items', { n: items.length })}</strong>
        {items.length > on && <span className="muted"> - {fmt('{n} switched off', { n: items.length - on })}</span>}
        {dups > 0 && kind !== 'class' && kind !== 'numbers' && <button type="button" className="btn secondary picker-dups" onClick={cleanDups}>{fmt('Remove {n} duplicates', { n: dups })}</button>}
      </div>
      {items.length > 0 && (
        <ul className="picker-checks" aria-label={tr('Items in use')}>
          {items.map((it, i) => (
            <li key={it.id}><label><input type="checkbox" checked={it.on} onChange={() => toggle(i)} /> <span>{it.text}</span></label></li>
          ))}
        </ul>
      )}
      <div className="modal-actions picker-actions">
        {kind === 'saved' ? (
          <>
            <button type="button" className="btn" disabled={!canSave} onClick={() => onSave({ ...result(), name })}>{tr('Save')}</button>
            {sure
              ? <button type="button" className="btn secondary" onClick={onDelete}>{tr('Yes, delete this list')}</button>
              : <button type="button" className="btn secondary" onClick={() => setSure(true)}>{tr('Delete list')}</button>}
          </>
        ) : (
          <>
            <button type="button" className="btn" disabled={!items.length || !!texts.error || on === 0} onClick={() => onUse({ kind, ...result(), a, b })}>{tr('Use this list')}</button>
            <button type="button" className="btn secondary" disabled={!canSave} onClick={() => onSave({ ...result(), name, asNew: true })}>{tr('Save as a list')}</button>
          </>
        )}
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
      </div>
    </Modal>
  )
}
