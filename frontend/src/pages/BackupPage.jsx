import { useCallback, useEffect, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import Modal from '../components/Modal.jsx'
import { useT } from '../components/LangContext.jsx'
import { ReadOnlyNote, useLock } from '../components/ReadOnly.jsx'
import { Icon } from '../components/Icons.jsx'
import { getAll } from '../db/db.js'
import RestoreDialog from '../components/RestoreDialog.jsx'
import EraseDialog from '../components/EraseDialog.jsx'
import { COUNTED, countRecords, formatWhen, agoText } from '../lib/backup.js'
import { lastBackup, addSample, removeSample, hasSample } from '../lib/backupStore.js'
import { ZIP_EXT, PICK_ACCEPT, BackupError, downloadWholeBackup, inspectBackupFile, pickProblem } from '../lib/backupZip.js'

function Counts({ counts }) {
  const tr = useT()
  return (
    <div className="chips">
      {COUNTED.map(({ store, label }) => (
        <span key={store} className={`chip ${counts[store] ? '' : 'dim'}`}><b>{counts[store] ?? 0}</b> {tr(label)}</span>
      ))}
    </div>
  )
}

export default function BackupPage({ school, onGo }) {
  const tr = useT()
  const { on: ro, lock } = useLock()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [counts, setCounts] = useState(null)
  const [last, setLast] = useState('')
  const [sample, setSample] = useState(false)
  const [erasing, setErasing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null) // { kind: 'ok' | 'error', text }
  const [pending, setPending] = useState(null) // parsed backup waiting for the teacher's OK
  const fileRef = useRef(null)

  const refresh = useCallback(async () => {
    try {
      const data = {}
      for (const { store } of COUNTED) data[store] = await getAll(store)
      setCounts(countRecords(data))
      setLast(await lastBackup())
      setSample(await hasSample())
    } catch (e) {
      console.warn(e)
      setNote({ kind: 'error', text: 'Could not read your saved data.' })
    }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const run = async (fn) => {
    setBusy(true); setNote(null)
    try { await fn() } catch (e) { console.warn(e); setNote({ kind: 'error', text: e instanceof BackupError ? e.message : 'Something went wrong. Please try again.' }) }
    setBusy(false)
  }

  const onDownload = () => run(async () => {
    await downloadWholeBackup()
    await refresh()
    setNote({ kind: 'ok', text: 'Backup saved to your Downloads folder.' })
  })

  const onPick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // same file can be picked again
    if (!file) return
    setNote(null)
    const problem = pickProblem(file)
    if (problem) { setNote({ kind: 'error', text: problem }); return }
    // The server reads the file and says what is inside; nothing is changed yet.
    await run(async () => { setPending({ file, info: await inspectBackupFile(file) }) })
  }

  const onAddSample = () => run(async () => {
    if (ro) return
    const s = await addSample(school.schoolYear)
    await refresh()
    setNote({ kind: 'ok', text: fmt('Added a sample class with {n} learners (school year {y}).', { n: s.learners.length, y: school.schoolYear }) })
  })
  const onRemoveSample = () => run(async () => {
    if (ro) return
    const n = await removeSample()
    await refresh()
    setNote({ kind: 'ok', text: fmt('Removed the sample data ({n} records).', { n }) })
  })

  const empty = counts && Object.values(counts).every((n) => n === 0)

  return (
    <section className="page">
      <PageHeader id="db-backup" onGo={onGo} />
      <ReadOnlyNote />

      {note && <div className={`card notice ${note.kind}`} role={note.kind === 'error' ? 'alert' : 'status'}>
        <Icon name={note.kind === 'ok' ? 'tick' : 'close'} size={18} /> <span>{tr(note.text)}</span>
      </div>}

      <div className="card">
        <h3>{tr('Back up')}</h3>
        <p className="muted">{fmt('Saves everything on this computer in one {ext} file: the school, every school year with its classes, learners, tests, scores and records, and your settings. Your password is not in the file.', { ext: ZIP_EXT })}</p>
        {counts && <p className="muted">{tr('The list below counts the school year that is open now; the file holds all of them.')}</p>}
        {counts && <Counts counts={counts} />}
        <p className="muted">
          {last ? `${tr('Last backup:')} ${formatWhen(last)} (${tr(agoText(last))}).` : tr('No backup yet.')}
          {' '}{tr('Keep the file on a flash drive. It holds learner names, so keep it like your class list.')}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onDownload} disabled={busy}><Icon name="backup" size={18} /> {tr('Download')}</button>
        </div>
      </div>

      <div className="card">
        <h3>{tr('Restore')}</h3>
        <p className="muted">{tr('Use a backup file to bring your data back, or to move it to another computer. Old .katuwang files work too. Restoring replaces everything on this computer and asks for your password.')}</p>
        <div className="actions">
          <input ref={fileRef} type="file" accept={PICK_ACCEPT} className="sr" tabIndex={-1} aria-hidden="true" onChange={onPick} />
          <button type="button" className="btn secondary" onClick={() => fileRef.current?.click()} disabled={busy}><Icon name="upload" size={18} /> {tr('Choose file')}</button>
        </div>
      </div>

      <div className="card">
        <h3>{tr('Sample data')}</h3>
        <p className="muted">
          {tr('A practice class (Grade 6 - Sample, 12 made-up learners) so you can try Katuwang without typing names. Removing it leaves your own classes alone.')}
        </p>
        <div className="actions">
          {sample
            ? <button type="button" className="btn secondary" onClick={onRemoveSample} disabled={busy || ro} title={lock().title}><Icon name="trash" size={18} /> {tr('Remove sample')}</button>
            : <button type="button" className="btn secondary" onClick={onAddSample} disabled={busy || ro} title={lock().title}><Icon name="plus" size={18} /> {tr('Add sample')}</button>}
          {sample && <button type="button" className="btn secondary" onClick={() => onGo('class')}>{tr('Open Classes')}</button>}
        </div>
      </div>

      <div className="card">
        <h3>{tr('Erase all data on this device')}</h3>
        <p className="muted">{tr('Removes every school year, the school profile and your saved settings from this computer. Your sign-in account and license stay. You can make a backup first. This is never locked, even when the license has ended.')}</p>
        <div className="actions"><button type="button" className="btn danger" onClick={() => setErasing(true)} disabled={busy}><Icon name="trash" size={18} /> {tr('Erase all data')}</button></div>
      </div>

      {erasing && <EraseDialog onBackupFirst={onDownload} onClose={() => setErasing(false)} />}

      {pending && (
        <RestoreDialog
          file={pending.file}
          info={pending.info}
          hasData={!empty}
          onBackupFirst={onDownload}
          onClose={() => setPending(null)}
          // Reload so the school, theme, menu and years are read again from the restored data.
          onDone={() => window.location.reload()}
        />
      )}
    </section>
  )
}
