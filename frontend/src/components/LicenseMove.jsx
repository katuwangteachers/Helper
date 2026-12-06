import { Icon } from './Icons.jsx'
import { useLang } from './LangContext.jsx'
import LicenseRelease from './LicenseRelease.jsx'
import './license.css'

// "Moving to another computer?" (plan "devlock" S3, 4.4). A license works on one computer; one free move each term, through the seller.
// Open by itself when the saved code is for another computer; folded (one line) for a working license. The request card above the code box is the one to use.
export default function LicenseMove({ open = false }) {
  const { t } = useLang()
  const steps = [
    [t('Install Katuwang on the new computer'), t('Open the License page there. It shows the Machine ID of that computer.')],
    [t('Send your request'), t('Type the name that is on your license and your email, press Copy request, and send it to your seller. Say that you want to move your license.')],
    [t('Paste the new code'), t('Your seller sends a code for the new computer, with the same end date. Paste it on the new computer and press Activate.')],
  ]
  return (
    <details className="card lic-move" open={open || undefined}>
      <summary><Icon name="arrow" size={18} /> <b>{t('Moving to another computer?')}</b></summary>
      <p className="auth-help">{t('Your license works on one computer. You can move it to a new one for free once each term, with help from your seller.')}</p>
      <ol className="lic-steps">
        {steps.map(([title, body], i) => (
          <li key={i}><span className="lic-n" aria-hidden="true">{i + 1}</span><div><b>{title}</b><p>{body}</p></div></li>
        ))}
      </ol>
      <LicenseRelease />
      <p className="auth-help lic-foot">{t('Your records stay on the old computer. Use Backup there and Restore on the new one. A second move in the same term is not free, and a license is for one person: someone else needs their own code.')}</p>
    </details>
  )
}
