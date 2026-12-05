import PageHeader from '../components/PageHeader.jsx'
import { Icon } from '../components/Icons.jsx'
import LicenseEntry from '../components/LicenseEntry.jsx'
import LegalCard from '../components/LegalCard.jsx'
import PremiumEmblem from '../components/PremiumEmblem.jsx'
import { LicenseCompare, HowToPremium, PriceCalculator, PriceTable, BeforeYouPay } from '../components/LicensePlans.jsx'
import { fmt } from '../components/AuthScreens.jsx'
import { useLang } from '../components/LangContext.jsx'
import { chipOf, dayText, planName, termText, opensList } from '../lib/license.js'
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
    else if (st.state === 'invalid') line = t('The saved code is not valid for this version of Katuwang. You are on the Free plan. Enter your code again.')
    else line = t('Free plan. Enter a license code, or try Premium free, to remove the limits.')
  }

  const showPlans = !!st?.enforced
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

      {st?.clockBack && <div className="auth-note warn" role="status">{fmt(t('The date on this computer is earlier than the last day Katuwang saw ({date}). Check the date and time of the computer. The license is judged by the later day, so it will not run longer by turning the clock back.'), { date: day(st.today) })}</div>}

      {/* Everything on one screen: Free vs Premium on the left; how to get Premium, the code box and the price on the right. Stacks on a narrow window. */}
      <div className={`lic-layout${showPlans ? '' : ' single'}`}>
        {showPlans && (
          <div className="lic-col">
            <div className="card">
              <h3><PremiumEmblem size={22} /> {t('Free and Premium')}</h3>
              <LicenseCompare license={st} />
              <p className="auth-help lic-foot">{t('Free keeps all your records, attendance, printing and backup. Going back to Free never deletes anything.')}</p>
            </div>
            <div className="card">
              <h3><Icon name="calendar" size={18} /> {t('Price')}</h3>
              <PriceTable />
            </div>
          </div>
        )}
        <div className="lic-col">
          {showHow && (
            <div className="card lic-how">
              <h3><Icon name="sparkles" size={18} /> {t('Become a Premium user')}</h3>
              <HowToPremium license={st} onStarted={onChanged} />
            </div>
          )}
          <div className="card">
            <h3><Icon name="key" size={18} /> {info ? t('Renew or change the code') : t('Enter your license code')}</h3>
            <p className="auth-help">
              {info ? t('A renewal is a new code. Paste it here; it replaces the old one and your records stay as they are.')
                : t('Paste the code you received, or load the .lic file. No internet is needed.')}
            </p>
            <LicenseEntry compact onActivated={onChanged} submitLabel={info ? t('Save new code') : t('Activate')} />
          </div>
          <LegalCard />
          {showPlans && (
            <>
              <div className="card">
                <h3><Icon name="items" size={18} /> {t('Before you pay')}</h3>
                <BeforeYouPay />
              </div>
              <div className="card">
                <h3><Icon name="sparkles" size={18} /> {t('Work out your total')}</h3>
                <PriceCalculator />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
