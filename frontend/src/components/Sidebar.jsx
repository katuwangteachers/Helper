import PremiumEmblem from './PremiumEmblem.jsx'
import { useTier } from './TierContext.jsx'
import { useRef, useState } from 'react'
import { useDrawerFocus } from './useDrawerFocus.js'
import { PAGES, WORKSPACE, TOOLS, SECTIONS, toolOf, sectionOf, isReportTab } from '../nav.js'
import { Icon } from './Icons.jsx'
import BrandLockup from './BrandLockup.jsx'
import { useT } from './LangContext.jsx'

// Collapsible side panel.
// Wide screens: full (labels) or collapsed (icons only, Ctrl+B). Phones: slide-in drawer.
export default function Sidebar({
  current, onGo, collapsed, onToggleCollapse, open, onClose,
  online, schoolDone, onAbout, onLogout,
}) {
  const t = useT()
  const side = useRef(null)
  useDrawerFocus(side, open) // comply C8b
  const { st, premium } = useTier()
  // Groups are collapsed by default except the one holding the current page, so the menu stays short.
  const [openMap, setOpenMap] = useState({})
  const [acctOpen, setAcctOpen] = useState(false) // closed until opened: the footer takes one row, not four
  const activeGroup = (toolOf(current) || sectionOf(current))?.id
  const group = (g) => {
    const isOpen = openMap[g.id] ?? activeGroup === g.id
    return (
      <div key={g.id} className={`group ${isOpen ? 'open' : ''}`}>
        <button type="button" className={`nav-item group-head ${activeGroup === g.id ? 'has-active' : ''}`}
                aria-expanded={isOpen} onClick={() => setOpenMap((m) => ({ ...m, [g.id]: !isOpen }))}>
          <span className="ico"><Icon name={g.icon} /></span>
          <span className="txt">{t(g.name)}</span>
          <span className="chev"><Icon name="chevron" size={16} /></span>
        </button>
        <div className="sub">{g.ids.map((id) => item(id, 'sub-item'))}</div>
      </div>
    )
  }

  const onAcctPage = current === 'account' || current === 'license' || current === 'settings'
  const isAcctOpen = acctOpen

  const item = (id, className = '') => {
    const p = PAGES[id]
    return (
      <button key={id} type="button" className={`nav-item ${className}`}
              onClick={() => onGo(id)} title={collapsed ? t(p.label) : undefined}
              aria-current={current === id || (id === 'reports' && isReportTab(current)) ? 'page' : undefined}>
        <span className="ico"><Icon name={p.icon} /></span>
        <span className="txt">{t(p.label)}</span>
        {id === 'school' && schoolDone && <span className="badge" title={t('Done')}><Icon name="tick" size={11} /></span>}
      </button>
    )
  }

  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside ref={side} className={`sidebar ${collapsed ? 'collapsed' : ''} ${open ? 'open' : ''}`} aria-label={t('Main menu')}>
        <div className="side-head">
          <button type="button" className="side-brand" onClick={onAbout} aria-label={t('About Katuwang')} title={t('About Katuwang')}>
            <BrandLockup variant="compact" size={36} motion="none" className="kw-still" />
            {st?.enforced && premium && <span className="side-emblem"><PremiumEmblem size={22} /></span>}
          </button>
          <button type="button" className="collapse-btn side-collapse" onClick={onToggleCollapse}
                  aria-label={collapsed ? t('Expand menu') : t('Collapse menu')} title={collapsed ? t('Expand menu (Ctrl+B)') : t('Collapse menu (Ctrl+B)')}>
            <span className="ico"><Icon name="collapse" size={18} /></span>
          </button>
          <button type="button" className="close-btn" onClick={onClose} aria-label={t('Close menu')}><Icon name="close" /></button>
        </div>

        <nav className="side-nav">
          {item('home')}

          <div className="sec-label"><span>{t('Workspace')}</span></div>
          {WORKSPACE.map((id) => item(id))}

          <div className="sec-label"><span>{t('Tools')}</span></div>
          {TOOLS.map((t) => group({ id: t.id, name: t.name, icon: t.icon, ids: t.steps }))}

          <div className="sec-label"><span>{t('Reports and data')}</span></div>
          {SECTIONS.map((x) => (x.flat ? x.flat.map((id) => item(id)) : group({ id: x.id, name: x.label, icon: x.icon, ids: x.items })))}
        </nav>

        <div className="side-foot">
          <div className={`group acct-group ${isAcctOpen ? 'open' : ''}`}>
            <button type="button" className={`nav-item group-head ${onAcctPage ? 'has-active' : ''}`} aria-expanded={isAcctOpen} aria-haspopup="true"
                    title={online ? t('Online') : t('Offline: everything still works')} onClick={() => setAcctOpen(!isAcctOpen)}>
              <span className="ico"><Icon name="user" /><span className={`led ${online ? '' : 'off'}`} aria-hidden="true" /></span>
              <span className="txt">{t('Account')}</span>
              <span className="chev"><Icon name="chevron" size={16} /></span>
            </button>
            <div className="sub">
              <button type="button" className="nav-item sub-item" onClick={() => onGo('account')} title={collapsed ? t('Change password') : undefined}
                      aria-current={current === 'account' ? 'page' : undefined}>
                <span className="ico"><Icon name="lock" size={18} /></span>
                <span className="txt">{t('Change password')}</span>
              </button>
              {item('license', 'sub-item')}
              {item('settings', 'sub-item')}
              <button type="button" className="nav-item sub-item" onClick={() => { onClose?.(); onLogout?.() }} title={collapsed ? t('Log out') : undefined}>
                <span className="ico"><Icon name="logout" size={18} /></span>
                <span className="txt">{t('Log out')}</span>
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  )
}
