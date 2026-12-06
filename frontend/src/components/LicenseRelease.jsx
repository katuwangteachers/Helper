import { useRef, useState } from 'react'
import { Icon } from './Icons.jsx'
import { useLang } from './LangContext.jsx'
import { licenseReleaseGet, licenseReleaseLoad, parseRelease, releaseFileName, announceChange, MAX_RELEASE_BYTES } from '../lib/license.js'
import './license.css'

// Release file (plan "devlock" S5, 4.4): save it on the OLD computer and send it to the seller; load it on the NEW computer so the 7-day trial and the
// Free sheet count of the old one are not given back. It proves and carries usage only: it never opens Premium. Sits inside "Moving to another computer?".
export default function LicenseRelease() {
  const { t } = useLang()
  const file = useRef(null)
  const [note, setNote] = useState(null) // { tone: 'ok' | 'error', text }

  const save = async () => {
    try {
      const data = await licenseReleaseGet()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      a.download = releaseFileName(data.exportedOn)
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      setNote({ tone: 'ok', text: t('Saved. Send this file to your seller with your request.') })
    } catch (e) {
      setNote({ tone: 'error', text: e.message })
    }
  }

  const load = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (f.size > MAX_RELEASE_BYTES) { setNote({ tone: 'error', text: t('That is not a Katuwang release file.') }); return }
    const r = new FileReader()
    r.onerror = () => setNote({ tone: 'error', text: t('Could not read that file.') })
    r.onload = async () => {
      const data = parseRelease(r.result)
      if (!data) { setNote({ tone: 'error', text: t('That is not a Katuwang release file.') }); return }
      try {
        await licenseReleaseLoad(data)
        setNote({ tone: 'ok', text: t('Loaded. The trial and the Free sheet count of the old computer are now counted here too.') })
        announceChange()
      } catch (err) {
        setNote({ tone: 'error', text: err.message })
      }
    }
    r.readAsText(f)
  }

  return (
    <div className="lic-release">
      <p className="auth-help">{t('A release file carries your trial and your Free sheet count to the new computer, so they are not reset. It does not open Premium by itself.')}</p>
      <div className="lic-release-row">
        <button type="button" className="btn secondary" onClick={save}><Icon name="backup" size={16} /> {t('Save release file (old computer)')}</button>
        <button type="button" className="btn secondary" onClick={() => file.current?.click()}><Icon name="upload" size={16} /> {t('Load release file (new computer)')}</button>
        <input ref={file} type="file" accept=".json,application/json" className="lic-file" tabIndex={-1} aria-hidden="true" onChange={load} />
      </div>
      {note && <div className={`auth-note ${note.tone === 'error' ? 'warn' : ''}`} role="status">{note.text}</div>}
    </div>
  )
}
