import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icons.jsx'
import { useLang } from './LangContext.jsx'
import { licenseRequestGet, licenseRequestSave, canCopyRequest, copyText, requestText, validEmail, cleanName } from '../lib/license.js'
import './license.css'

// License request card (plan "devlock" S1, 4.1b): the Machine ID found by the app, the Name and Email of the buyer, and one Copy button that
// puts a ready-to-send block on the clipboard. Name and email are remembered on this PC so they are not typed again.
export default function LicenseRequest() {
  const { t } = useLang()
  const [form, setForm] = useState(null) // {machineId, machineIdFound, name, email, appVersion}
  const [failed, setFailed] = useState(false)
  const [touched, setTouched] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const timer = useRef(null)
  const block = useRef(null)

  useEffect(() => {
    let alive = true
    licenseRequestGet().then((r) => { if (alive) setForm(r) }).catch(() => { if (alive) setFailed(true) })
    return () => { alive = false; clearTimeout(timer.current) }
  }, [])

  if (failed) return <div className="auth-note warn" role="status">{t('Cannot reach Katuwang. Check that it is still running.')}</div>
  if (!form) return <p className="muted">{t('Loading...')}</p>

  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setCopied(false) }
  const keep = () => { setTouched(true); licenseRequestSave(cleanName(form.name), form.email.trim()).catch(() => { /* a note that is not kept is typed again, nothing is lost */ }) }
  const emailBad = touched && form.email.trim() !== '' && !validEmail(form.email)
  const ready = canCopyRequest(form)
  const text = form.machineIdFound ? requestText(form) : ''

  const copy = async () => {
    keep()
    const ok = await copyText(text)
    if (ok) {
      setCopyFailed(false); setCopied(true)
      clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 2000)
    } else {
      setCopyFailed(true) // show the text selected, so Ctrl + C works
      requestAnimationFrame(() => { block.current?.focus(); block.current?.select() })
    }
  }

  return (
    <div className="lic-req">
      <div className="field">
        <span className="field-label">{t('Machine ID')}</span>
        {form.machineIdFound
          ? <div className="lic-mid" aria-label={t('Machine ID')}>{form.machineId}</div>
          : <div className="auth-note warn">{t('Katuwang could not read the ID of this computer. Tell your seller; they can issue a code by hand.')}</div>}
      </div>
      <div className="lic-req-row">
        <label className="field"><span className="field-label">{t('Name on the license')}</span>
          <input type="text" value={form.name} onChange={set('name')} onBlur={keep} maxLength={120} autoComplete="name" />
        </label>
        <label className="field"><span className="field-label">{t('Email')}</span>
          <input type="email" value={form.email} onChange={set('email')} onBlur={keep} maxLength={200} autoComplete="email" spellCheck={false}
                 aria-invalid={emailBad || undefined} />
        </label>
      </div>
      {emailBad && <div className="auth-note error" role="alert">{t('That does not look like an email address.')}</div>}
      <div className="lic-actions">
        <button type="button" className="btn" onClick={copy} disabled={!ready}>
          <Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? t('Copied') : t('Copy request')}
        </button>
        <span className="muted lic-req-hint" role="status">{copied ? t('Send this to your seller.') : (ready ? '' : t('Fill in the name and email to copy.'))}</span>
      </div>
      {copyFailed && (
        <>
          <p className="auth-help">{t('Katuwang could not copy by itself. The text is selected: press Ctrl + C, then send it to your seller.')}</p>
          <textarea ref={block} className="paste lic-req-text" readOnly value={text} rows={5} spellCheck={false} onFocus={(e) => e.target.select()} />
        </>
      )}
    </div>
  )
}
