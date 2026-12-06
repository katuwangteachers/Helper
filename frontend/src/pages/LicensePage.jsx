import PageHeader from '../components/PageHeader.jsx'
import { Icon } from '../components/Icons.jsx'
import LicenseEntry from '../components/LicenseEntry.jsx'
import LicenseRequest from '../components/LicenseRequest.jsx'
import LicenseMove from '../components/LicenseMove.jsx'
import LegalCard from '../components/LegalCard.jsx'
import PremiumEmblem from '../components/PremiumEmblem.jsx'
import { LicenseCompare, HowToPremium, PriceCalculator, PriceTable, BeforeYouPay } from '../components/LicensePlans.jsx'
import { fmt } from '../components/AuthScreens.jsx'
import { useLang } from '../components/LangContext.jsx'
import { chipOf, dayText, planName, termText, opensList, showRequestCard, deviceProblem } from '../lib/license.js'
import '../components/authScreens.css'
import '../components/license.css'

// License page (plan "license" S5): who the license is for, when it ends, and the box to enter or renew a code.
export default function LicensePage({ license, onChanged, onGo }) {
  const { t, lang } = useLang()
  const locale = lang === 'fil' ? 'fil-PH' : 'en-PH'
  const st = license
  const info = st?.licensee
  const chip = chipOf(st)
  const day = (iso) => dayText(iso, locale)
  const term = termText(info)

  let line = ''
  if (st) {
    if (!st.enforced) line = t('License checking is off in this build. Everything works.')
    else if (st.state === 'active') line = fmt(t('Active. {n} day(s) left.'), { n: st.daysLeft })
    else if (st.state === 'grace') line = fmt(t('Ended. Premium still works for {n} more day(s), then Katuwang goes back to Free.'), { n: st.graceDays + st.daysLeft })
    else if (st.tierSource === 'trial') line = fmt(t('Premium trial. {n} day(s) left, then Katuwang goes back to Free.'), { n: st.trial.daysLeft })
    else if (st.state === 'expired') line = t('Your Premium license ended. You are on the Free plan. Nothing was deleted. Enter a new code to get Premium again.')
    else if (st.problem === 'moved') line = t('This license was moved to another computer. You are on the Free plan. If this is a mistake, ask your seller.')
    else if (st.problem === 'wrong_device') line = t('This code was issued for a different computer. You are on the Free plan. Send the Machine ID below to your seller to get a code for this computer.')
    else if (st.problem === 'unbound_code') line = t('The saved code is from an older version and is not tied to a computer. You are on the Free plan. Ask your seller for a new code with the request below.')
    else if (st.state === 'invalid') line = t('The saved code is not valid for this version of Katuwang. You are on the Free plan. Enter your code again.')
    else line = t('Free plan. Enter a license code, or try Premium free, to remove the limits.')
  }

  const showPlans = !!st?.enforced
  const showRequest = showRequestCard(st)
  const devBad = deviceProblem(st)
  const showMove = !!st?.enforced && (!!devBad || st.tierSource === 'license')
  const showHow = showPlans && (st.tier === 'free' || st.tierSource === 'trial')

  return (
    <section className="page wide license-page">
      <PageHeader id="license" onGo={onGo} />

      <div className="card lic-sum">
        <span className="lic-ico" aria-hidden="true">{st?.enforced && st.tier === 'premium' ? <PremiumEmblem size={28} /> : <Icon name="key" size={22} />}</span>
        <div>
          <small className="muted">{t('Your license')}</small>
          <div><b>{st ? line : t('Loading...')}</b></div>
        </div>
        {chip && <span className={`chip ${chip.tone}`}>{fmt(t(chip.text), { n: chip.n })}</span>}
        {info && (
          <dl>
            <div><dt>{t('Licensed to')}</dt><dd>{info.name}</dd></div>
            <div><dt>{t('Plan')}</dt><dd>{t(planName(info))}</dd></div>
            {term && <div><dt>{t('Covers')}</dt><dd>{fmt(t(term.text), term)}</dd></div>}
            {opensList(info).length > 0 && <div><dt>{t('Opens')}</dt><dd>{opensList(info).map((n) => t(n)).join(', ')}</dd></div>}
            <div><dt>{t('Issued')}</dt><dd>{day(info.issued)}</dd></div>
            <div><dt>{t('Ends')}</dt><dd>{day(info.expires)}</dd></div>
          </dl>
        )}
      </div>

      {devBad && <div className="auth-note warn" role="status">{t(devBad === 'moved'
        ? 'This license was moved to another computer, so it does not open Premium here. Nothing was deleted. If this is a mistake, ask your seller.'
        : devBad === 'wrong_device'
        ? 'This license was made for a different computer, so it does not open Premium here. Nothing was deleted. Send your Machine ID (the card below) to your seller to get a code for this computer.'
        : 'This code was made before licenses were tied to a computer, so it does not open Premium. Nothing was deleted. Send your Machine ID (the card below) to your seller to get a new code.')}</div>}

      {st?.clockBack && <div className="auth-note warn" role="status">{fmt(t('The date on this computer is earlier than the last day Katuwang saw ({date}). Check the date and time of the computer. The license is judged by the later day, so it will not run longer by turning the clock back.'), { date: day(st.today) })}</div>}

      {/* The cards flow through two balanced columns (CSS columns), so both sides end at about the same height whatever cards show.
          Order: what the teacher does first (get Premium, ask, move, enter the code), then the reference cards (plans, price, total, money rules, Terms). Stacks on a narrow window. */}
      <div className={`lic-layout${showPlans ? '' : ' single'}`}>
        {showHow && (
          <div className="card lic-how">
            <h3><Icon name="sparkles" size={18} /> {t('Become a Premium user')}</h3>
            <HowToPremium license={st} onStarted={onChanged} />
          </div>
        )}
        {showRequest && (
          <div className="card lic-request">
            <h3><Icon name="items" size={18} /> {t('Ask for a license')}</h3>
            <p className="auth-help">{t('A license works on the computer it was made for. Send this request to your seller; the code you get back will open Premium here.')}</p>
            <LicenseRequest />
          </div>
        )}
        {showMove && <LicenseMove open={!!devBad} />}
        <div className="card">
          <h3><Icon name="key" size={18} /> {info ? t('Renew or change the code') : t('Enter your license code')}</h3>
          <p className="auth-help">
            {info ? t('A renewal is a new code. Paste it here; it replaces the old one and your records stay as they are.')
              : t('Paste the code you received, or load the .lic file. No internet is needed.')}
          </p>
          <LicenseEntry compact onActivated={onChanged} submitLabel={info ? t('Save new code') : t('Activate')} />
        </div>
        {showPlans && (
          <>
            <div className="card">
              <h3><PremiumEmblem size={22} /> {t('Free and Premium')}</h3>
              <LicenseCompare license={st} />
              <p className="auth-help lic-foot">{t('Free keeps all your records, attendance, printing and backup. Going back to Free never deletes anything.')}</p>
            </div>
            <div className="card">
              <h3><Icon name="calendar" size={18} /> {t('Price')}</h3>
              <PriceTable />
            </div>
            <div className="card">
              <h3><Icon name="sparkles" size={18} /> {t('Work out your total')}</h3>
              <PriceCalculator />
            </div>
            <div className="card">
              <h3><Icon name="items" size={18} /> {t('Before you pay')}</h3>
              <BeforeYouPay />
            </div>
            <LegalCard />
          </>
        )}
      </div>
    </section>
  )
}
