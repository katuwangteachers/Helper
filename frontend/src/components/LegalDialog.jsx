import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { Icon } from './Icons.jsx'
import { useT } from './LangContext.jsx'
import { LEGAL_IDS, LEGAL_TITLES, LEGAL_VERSION, parseLegal, inlinePieces } from '../lib/legal.js'
import { LEGAL_ICONS, splitTitle, splitLead, readMinutes, nextTab } from '../lib/legalView.js'
import { BRAND, CONTACT } from '../brand.js'
import terms from '../data/legal/terms-of-service.md?raw'
import privacy from '../data/legal/privacy-policy.md?raw'
import refund from '../data/legal/refund-policy.md?raw'
import storage from '../data/legal/local-storage-notice.md?raw'
import price from '../data/legal/price-and-fees.md?raw'
import './legalDialog.css'

const TEXTS = { terms, privacy, refund, storage, price }

function Inline({ text }) {
  return inlinePieces(text).map((p, i) => (p.k === 'b' ? <strong key={i}>{p.s}</strong> : p.k === 'todo' ? <mark key={i} className="legal-todo">{p.s}</mark> : <span key={i}>{p.s}</span>))
}

// Numbered lists are the clauses: each one is a card with its number, a bold lead-in as its title, and the rest as the text.
function Clause({ n, item }) {
  const { lead, rest } = splitLead(item)
  return (
    <li className="lg-clause">
      <span className="lg-num" aria-hidden="true">{n}</span>
      <div className="lg-clause-body">
        {lead && <h5 className="lg-clause-title"><Inline text={lead} /></h5>}
        {rest && <p><Inline text={rest} /></p>}
      </div>
    </li>
  )
}

function Blocks({ text }) {
  const blocks = useMemo(() => parseLegal(text), [text])
  return blocks.map((b, i) => {
    if (b.t === 'h1') return null // drawn by the header of the reading pane
    if (b.t === 'h2') return <h5 key={i} className="legal-h2"><Inline text={b.text} /></h5>
    if (b.t === 'ul') return <ul key={i} className="lg-ul">{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>
    if (b.t === 'ol') return <ol key={i} className="lg-ol">{b.items.map((x, j) => <Clause key={j} n={j + 1} item={x} />)}</ol>
    if (b.t === 'table') return (
      <div key={i} className="legal-table table-wrap"><table className="table">
        <thead><tr>{b.head.map((h, j) => <th key={j}><Inline text={h} /></th>)}</tr></thead>
        <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Inline text={c} /></td>)}</tr>)}</tbody>
      </table></div>
    )
    return <p key={i} className="lg-p"><Inline text={b.text} /></p>
  })
}

// The legal texts in one pop-up: a list of five documents on the left, the text on the right. English only for now (a lawyer should check the texts first).
export default function LegalDialog({ start = 'terms', onClose }) {
  const t = useT()
  const [id, setId] = useState(LEGAL_IDS.includes(start) ? start : 'terms')
  const [pct, setPct] = useState(0)
  const [away, setAway] = useState(false)
  const pane = useRef(null)
  const text = TEXTS[id]
  const head = useMemo(() => { const h = parseLegal(text).find((b) => b.t === 'h1'); return splitTitle(h ? h.text : LEGAL_TITLES[id]) }, [text, id])
  const minutes = useMemo(() => readMinutes(text), [text])
  useEffect(() => { if (pane.current) pane.current.scrollTop = 0; setPct(0); setAway(false) }, [id])
  const onScroll = (e) => {
    const el = e.currentTarget, max = el.scrollHeight - el.clientHeight
    setPct(max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 100)
    setAway(el.scrollTop > 320)
  }
  const onKey = (e) => {
    const to = nextTab(LEGAL_IDS, id, e.key)
    if (!to) return
    e.preventDefault(); setId(to)
    requestAnimationFrame(() => document.getElementById(`legal-tab-${to}`)?.focus())
  }
  return (
    <Modal title={t('Terms and Privacy')} onClose={onClose} wide className="legal-modal">
      <div className="lg-wrap">
        <div className="lg-nav" role="tablist" aria-label={t('Legal texts')} aria-orientation="vertical" onKeyDown={onKey}>
          {LEGAL_IDS.map((k) => (
            <button key={k} type="button" role="tab" id={`legal-tab-${k}`} tabIndex={id === k ? 0 : -1} aria-selected={id === k} aria-controls="legal-panel" className={`lg-tab${id === k ? ' on' : ''}`} onClick={() => setId(k)}>
              <span className="lg-tab-ico"><Icon name={LEGAL_ICONS[k]} size={18} /></span>
              <span className="lg-tab-txt">{t(LEGAL_TITLES[k])}</span>
            </button>
          ))}
        </div>
        <section className="lg-read" aria-labelledby={`legal-tab-${id}`}>
          <div className="lg-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
          <div className="lg-scroll" id="legal-panel" role="tabpanel" aria-labelledby={`legal-tab-${id}`} tabIndex={0} ref={pane} onScroll={onScroll}>
            <header className="lg-head">
              <h4 className="lg-title">{t(head.title)}</h4>
              <p className="lg-meta">
                <span className="lg-chip">{BRAND.name}{head.sub ? ` · ${head.sub}` : ''}</span>
                {head.meta && <span className="lg-chip draft">{head.meta}</span>}
                <span className="lg-chip">{minutes} {t('min read')}</span>
              </p>
            </header>
            <Blocks text={text} />
          </div>
          {away && <button type="button" className="lg-top" onClick={() => { pane.current?.scrollTo({ top: 0 }); pane.current?.focus() }} aria-label={t('Back to top')}><Icon name="up" size={18} /></button>}
        </section>
      </div>
      <div className="lg-foot">
        <p className="muted">{BRAND.name} · {t('Version')} {LEGAL_VERSION} · {t('Questions? Write to')} <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></p>
        <button type="button" className="btn secondary" onClick={onClose}>{t('Close')}</button>
      </div>
    </Modal>
  )
}
