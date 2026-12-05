import { useMemo, useState } from 'react'
import Modal from './Modal.jsx'
import { Icon } from './Icons.jsx'
import { useT } from './LangContext.jsx'
import './phoneLink.css'
import { qrShape, phoneAddress, formatPin, hostOf } from '../lib/phoneLink.js'

// s33: Connect a phone. QR code + short address + 6-digit code; once a phone is in, a count of pictures received and Disconnect.
// `link` is what usePhoneLink() returns. Works with no internet (only the Wi-Fi or the Windows hotspot is needed).
export default function PhoneLinkDialog({ link, onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const shape = useMemo(() => qrShape(link.qrText), [link.qrText])
  const noAddress = Array.isArray(link.urls) && link.urls.length === 0
  const [copied, setCopied] = useState(false)
  const address = phoneAddress(link.base)
  const pin = formatPin(link.ticket?.pin) // "403 455"
  const digits = (pin || '').replace(/\s/g, '').split('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the address is on screen to type */ }
  }

  return (
    <Modal title={tr('Connect a phone')} onClose={onClose} wide className="phone-modal">
      {link.connected ? (
        <>
          <div className="phone-done">
            <span className="phone-done-ico"><Icon name="phone" size={22} /></span>
            <div>
              <strong>{tr('Phone connected')}</strong>
              <div className="phone-done-n">{fmt(link.taken === 1 ? '{n} photo received' : '{n} photos received', { n: link.taken })}</div>
            </div>
          </div>
          <p className="muted">{tr('Take a picture of each answer sheet on the phone. It appears in the list on this page and is read at once.')}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => link.disconnect()}>{tr('Disconnect')}</button>
            <button type="button" className="btn" onClick={onClose}>{tr('Done')}</button>
          </div>
        </>
      ) : noAddress ? (
        <>
          <p className="error" role="alert">{tr('This computer has no network address yet.')}</p>
          <p className="muted">{tr('Connect this computer to the school Wi-Fi, or turn on the Windows Mobile hotspot (Settings > Network > Mobile hotspot) and join it with the phone. No internet is needed.')}</p>
          <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>{tr('Close')}</button></div>
        </>
      ) : (
        <>
          <p className="muted phone-intro">{tr('On the phone, scan this code with the camera. Or open the address below and type the code.')}</p>
          <div className="phone-link">
            <div className="phone-qr" aria-label={tr('QR code')}>
              {shape
                ? (
                  <svg viewBox={`-4 -4 ${shape.size + 8} ${shape.size + 8}`} shapeRendering="crispEdges" role="img" aria-label={tr('QR code')}>
                    <rect x="-4" y="-4" width={shape.size + 8} height={shape.size + 8} fill="#fff" />
                    {shape.runs.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height="1" fill="#000" />)}
                  </svg>
                )
                : <span className="muted">{link.problem ? tr('Could not make a code. Close this and try again.') : tr('Making a code…')}</span>}
            </div>
            <div className="phone-side">
              <div className="phone-block">
                <span className="field-label">{tr('Address')}</span>
                <div className="phone-addr-row">
                  <Icon name="globe" size={16} />
                  <span className="phone-addr">{address}</span>
                  <button type="button" className="icon-btn phone-copy" onClick={copy} aria-label={tr('Copy')} title={copied ? tr('Copied') : tr('Copy')}>
                    <Icon name={copied ? 'tick' : 'copy'} size={16} />
                  </button>
                </div>
              </div>
              <div className="phone-block">
                <span className="field-label">{tr('Code')}</span>
                <div className="phone-pin" aria-label={pin || undefined}>
                  {digits.length ? digits.map((d, i) => <span key={i} className="pin-digit">{d}</span>) : <span className="pin-wait">···</span>}
                </div>
                <div className="phone-timer" aria-hidden="true"><span key={pin} style={{ animationDuration: '45s' }} /></div>
                <p className="muted phone-note">{tr('The code changes about every 45 seconds.')}</p>
              </div>
            </div>
          </div>
          {link.urls && link.urls.length > 1 && (
            <label className="field phone-pick">
              <span className="field-label">{tr('This computer has more than one address. Pick the one on the same Wi-Fi as the phone.')}</span>
              <select value={link.chosen} onChange={(e) => link.setChosen(e.target.value)}>
                {link.urls.map((u) => <option key={u} value={u}>{hostOf(u)}</option>)}
              </select>
            </label>
          )}
          <ul className="phone-tips">
            <li><Icon name="globe" size={16} /><span>{tr('The phone and this computer must be on the same Wi-Fi. No internet is needed. No school Wi-Fi? Turn on the Windows Mobile hotspot and join it with the phone.')}</span></li>
            <li><Icon name="lock" size={16} /><span>{tr('The phone cannot reach this computer? Allow Katuwang in Windows Firewall for private networks.')}</span></li>
          </ul>
          <div className="modal-foot"><button type="button" className="btn secondary" onClick={onClose}>{tr('Close')}</button></div>
        </>
      )}
    </Modal>
  )
}
