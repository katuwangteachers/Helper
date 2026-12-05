import PageHeader from './PageHeader.jsx'
import { Icon } from './Icons.jsx'
import { useT } from './LangContext.jsx'
import './license.css'

// A Premium-only page, shown as a card instead of a hidden menu: the lock, one line of why, and the way to Premium (the License page).
export default function LockedFeature({ pageId, name, onGo }) {
  const t = useT()
  return (
    <section className="page">
      <PageHeader id={pageId} onGo={onGo} />
      <div className="card empty-state lic-locked">
        <span className="lic-ico" aria-hidden="true"><Icon name="lock" size={24} /></span>
        <h3>{t('{name} is a Premium feature').split('{name}').join(t(name))}</h3>
        <p className="muted">{t('The Free plan does not include it. Try Premium free for 7 days, or enter your license code, on the License page.')}</p>
        <div className="actions" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn" onClick={() => onGo('license')}><Icon name="key" size={16} /> {t('Get Premium')}</button>
        </div>
      </div>
    </section>
  )
}
