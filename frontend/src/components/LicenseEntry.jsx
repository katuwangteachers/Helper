import { useRef, useState } from 'react'
import { Icon } from './Icons.jsx'
import { useLang } from './LangContext.jsx'
import { licenseActivate, announceChange, cleanCode, looksLikeCode, MAX_FILE_BYTES } from '../lib/license.js'
import './license.css'

// Paste box + "Load .lic file" + Activate. Used on the License page and on the first-run screen.
// The server decides; the box only says "that does not look like a code" before sending, and shows the server's own words after.
export default function LicenseEntry({ onActivated, submitLabel, compact = false }) {
  const { t } = useLang()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const file = useRef(null)

  const load = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (f.size > MAX_FILE_BYTES) { setError(t('That file is not a license file.')); return }
    const r = new FileReader()
    r.onload = () => { setText(String(r.result || '').trim()); setError('') }
    r.onerror = () => setError(t('Could not read that file.'))
    r.readAsText(f)
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!cleanCode(text)) { setError(t('Paste the license code you received.')); return }
    if (!looksLikeCode(text)) { setError(t('That does not look like a Katuwang license code. It starts with KTW1-.')); return }
    setBusy(true); setError(''); setSaved(false)
    try {
      const st = await licenseActivate(cleanCode(text))
      setText(''); setSaved(true)
      announceChange()
      onActivated?.(st)
    } catch (err) { setError(t(err.message)) } finally { setBusy(false) }
  }

  return (
    <form className={`lic-entry${compact ? ' compact' : ''}`} onSubmit={submit} noValidate>
      {error && <div className="auth-note error" role="alert">{error}</div>}
      {saved && !error && <div className="auth-note ok" role="status">{t('License code saved.')}</div>}
      <label className="field-label" htmlFor="lic-code">{t('License code')}</label>
      <textarea id="lic-code" className="paste" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoComplete="off" maxLength={4000}
                placeholder="KTW1-..." />
      <div className="lic-actions">
        <button type="submit" className="btn" disabled={busy}><Icon name="key" size={16} /> {submitLabel || t('Activate')}</button>
        <button type="button" className="btn secondary" onClick={() => file.current?.click()}><Icon name="upload" size={16} /> {t('Load .lic file')}</button>
        <input ref={file} type="file" accept=".lic,.txt,text/plain" className="lic-file" tabIndex={-1} aria-hidden="true" onChange={load} />
      </div>
    </form>
  )
}
