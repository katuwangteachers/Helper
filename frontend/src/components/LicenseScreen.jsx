import { AuthFrame } from './AuthScreens.jsx'
import LicenseEntry from './LicenseEntry.jsx'
import LicenseRequest from './LicenseRequest.jsx'
import { deviceProblem } from '../lib/license.js'
import { useLang } from './LangContext.jsx'
import { LicenseCompare, TrialButton } from './LicensePlans.jsx'

// First-run screen: shown once after signing in when the build enforces licenses and there is no working code.
// T6: no code means the Free plan, never read-only. The screen offers the 7-day Premium trial, a code, or "Continue with Free".
// Layout: one card that fits the window without scrolling. Free vs Premium on the left; the code box, the trial and "Continue with Free" on the right.
export default function LicenseScreen({ license, onDone, theme, onToggleTheme }) {
  const { t } = useLang()
  const ended = license?.state === 'expired'
  const dev = deviceProblem(license)
  const bad = license?.state === 'invalid' && !dev
  return (
    <AuthFrame theme={theme} onToggleTheme={onToggleTheme} xl>
      <h1>{dev === 'moved' ? t('This license was moved to another computer') : dev ? t('This license is not for this computer') : ended ? t('Your Premium license has ended') : bad ? t('Enter your license code again') : t('Welcome to Katuwang')}</h1>
      <p className="auth-lead">
        {dev === 'moved' ? t('This license was moved to another computer, so it does not open Premium here. Nothing was deleted. If this is a mistake, ask your seller.')
          : dev === 'wrong_device' ? t('This license was made for a different computer, so it does not open Premium here. Nothing was deleted. Send the request below to your seller to get a code for this computer.')
          : dev === 'unbound_code' ? t('This code was made before licenses were tied to a computer, so it does not open Premium. Nothing was deleted. Send the request below to your seller to get a new code.')
          : ended ? t('You are on the Free plan and nothing was deleted. Enter a new code to get Premium again.')
          : bad ? t('The saved code is not valid for this version of Katuwang.')
          : t('Katuwang is free to use with limits. Have a license code? Paste it, or load the .lic file. No internet is needed.')}
      </p>
      <div className="lic-two">
        <div className="lic-two-l">
          <LicenseCompare license={license} />
        </div>
        <div className="lic-two-r">
          {dev && <LicenseRequest />}
          <LicenseEntry compact onActivated={onDone} />
          <p className="lic-or"><span>{t('or')}</span></p>
          <div className="auth-actions">
            <TrialButton license={license} onStarted={onDone} />
            <button type="button" className="btn secondary" onClick={onDone}>{t('Continue with Free')}</button>
          </div>
        </div>
      </div>
      <p className="auth-help lic-foot">{t('Free keeps all your records, attendance, printing and backup. Going back to Free never deletes anything.')}</p>
    </AuthFrame>
  )
}
