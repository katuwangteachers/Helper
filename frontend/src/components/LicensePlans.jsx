import { useEffect, useState } from 'react'
import { Icon } from './Icons.jsx'
import PremiumEmblem from './PremiumEmblem.jsx'
import { useT } from './LangContext.jsx'
import { fmt } from './AuthScreens.jsx'
import { COMPARE, limitsOf } from '../lib/tier.js'
import { licensePrice, licenseStartTrial, announceChange } from '../lib/license.js'
import './license.css'

// Free vs Premium, in a small table. {classes} and {sheets} come from the server's limits.
// The column of the plan the person is on carries a small "Your plan" mark; locked and open cells carry an icon so the table reads at a glance.
export function LicenseCompare({ license }) {
  const t = useT()
  const l = limitsOf(license)
  const say = (k) => fmt(t(k), { classes: l.classes, sheets: l.sheets })
  const on = license?.enforced ? (license.tier === 'premium' ? 'premium' : 'free') : ''
  const cell = (k) => (
    <span className="lic-cell">
      {(k === 'Locked' || k === 'Preview only') && <Icon name="lock" size={14} />}
      {(k === 'Open' || k === 'No limit' || k === 'All styles') && <Icon name="tick" size={14} />}
      {say(k)}
    </span>
  )
  const head = (key, label) => (
    <th scope="col" className={on === key ? 'lic-on' : undefined}>
      <span className="lic-th">{key === 'premium' && <PremiumEmblem size={18} />}{label}{on === key && <span className="chip good lic-mark">{t('Your plan')}</span>}</span>
    </th>
  )
  const td = (key, k) => <td className={on === key ? 'lic-on' : undefined}>{cell(k)}</td>
  return (
    <div className="table-wrap">
      <table className="table lic-compare">
        <thead><tr><th scope="col">{t('What you get')}</th>{head('free', t('Free'))}{head('premium', t('Premium'))}</tr></thead>
        <tbody>{COMPARE.map((r) => <tr key={r.what}><th scope="row">{t(r.what)}</th>{td('free', r.free)}{td('premium', r.premium)}</tr>)}</tbody>
      </table>
    </div>
  )
}

// Three short steps to Premium: try it, get a code, paste it. Shown on the License page while the copy is on Free or in the trial.
export function HowToPremium({ license, onStarted }) {
  const t = useT()
  const tr = license?.trial
  let trialLine = fmt(t('One time, {n} days, no code and no payment. When it ends Katuwang goes back to Free and nothing is deleted.'), { n: tr?.days ?? 7 })
  if (license?.tierSource === 'trial' && tr) trialLine = fmt(t('Your free trial is running: {n} day(s) left.'), { n: tr.daysLeft })
  else if (tr?.state === 'ended') trialLine = t('Your free trial has ended.')
  const steps = [
    { title: t('Try Premium free'), body: trialLine, extra: <TrialButton license={license} onStarted={onStarted} /> },
    { title: t('Get a code from your seller'), body: t('See the price, pay your seller, and you receive a code that starts with KTW1- or a .lic file.') },
    { title: t('Paste the code in the box'), body: t('No internet is needed. Premium starts right away and your records stay as they are.') },
  ]
  return (
    <ol className="lic-steps">
      {steps.map((s, i) => (
        <li key={s.title}>
          <span className="lic-n" aria-hidden="true">{i + 1}</span>
          <div><b>{s.title}</b><p>{s.body}</p>{s.extra}</div>
        </li>
      ))}
    </ol>
  )
}

// The one-time 7-day Premium trial, a button and never automatic. Only offered while the server says it is available.
export function TrialButton({ license, onStarted, className = 'btn' }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (license?.tier === 'premium' || license?.trial?.state !== 'available') return null
  const go = async () => {
    setBusy(true); setErr('')
    try { await licenseStartTrial(); announceChange(); onStarted?.() } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <>
      <button type="button" className={className} onClick={go} disabled={busy}>{fmt(t('Try Premium free for {n} days'), { n: license.trial.days })}</button>
      {err && <p className="error" role="alert">{err}</p>}
    </>
  )
}

// C9 (items 9 and 10): the whole price list and the money rules, shown on the License page before anyone pays.
// The numbers come from the server (the same arithmetic as the calculator), so this table can never differ from what a code costs.
const PRICE_ROWS = [[1, 1, '1 term'], [1, 2, '2 terms'], [1, 3, 'Full school year (3 terms)']]
export function PriceTable() {
  const t = useT()
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    Promise.all(PRICE_ROWS.map(([a, b]) => licensePrice(a, b))).then((r) => live && setRows(r)).catch((e) => live && setErr(e.message))
    return () => { live = false }
  }, [])
  return (
    <div className="lic-plans">
      {err && <p className="error" role="alert">{err}</p>}
      {rows && (
        <div className="table-wrap">
          <table className="table lic-prices">
            <caption className="sr">{t('Price list')}</caption>
            <thead><tr><th scope="col">{t('Terms')}</th><th scope="col">{t('Runs for')}</th><th scope="col">{t('Price')}</th></tr></thead>
            <tbody>{rows.map((q, i) => <tr key={PRICE_ROWS[i][2]}><th scope="row">{t(PRICE_ROWS[i][2])}</th><td>{fmt(t('{n} days'), { n: q.validDays })}</td><td><b>{q.currency} {q.total}</b></td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// The money rules, in their own card on the left of the License page (it keeps the two columns about the same height).
export function BeforeYouPay() {
  const t = useT()
  return (
    <div className="lic-fair">
      <ul>
        <li>{t('No automatic renewal. Katuwang never charges you and never asks for a card or e-wallet number. You pay your seller yourself, and a renewal is a new code you choose to buy.')}</li>
        <li>{t('Every price includes all Premium features. There is no charge per learner or per sheet, and no VAT is added.')}</li>
        <li>{t('If your payment method (GCash, a bank, and so on) charges a fee, you pay that fee. Your seller adds nothing else.')}</li>
        <li>{t('A term you already paid for keeps its price. Prices for later terms may change if Katuwang gets more features; this list is always the current one.')}</li>
      </ul>
    </div>
  )
}

// The price for the periods (terms) the buyer will use; the server does the arithmetic.
export function PriceCalculator() {
  const t = useT()
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(3)
  const [q, setQ] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    setErr('')
    licensePrice(from, to).then((r) => live && setQ(r)).catch((e) => { if (live) { setQ(null); setErr(e.message) } })
    return () => { live = false }
  }, [from, to])
  const names = ['1st Term', '2nd Term', '3rd Term'] // DepEd's three-term school year (SY 2026-2027 on)
  const pick = (label, value, set, other) => (
    <label className="field"><span className="field-label">{label}</span>
      <select value={value} onChange={(e) => { const v = Number(e.target.value); set(v); other(v) }}>{names.map((n, i) => <option key={n} value={i + 1}>{t(n)}</option>)}</select>
    </label>
  )
  return (
    <div className="lic-plans">
      <div className="lic-priceRow">
        <div className="lic-periods">
          {pick(t('From'), from, setFrom, (v) => { if (v > to) setTo(v) })}
          {pick(t('To'), to, setTo, (v) => { if (v < from) setFrom(v) })}
        </div>
        {q && <div className="lic-total"><small>{t('Total')}</small>{q.currency} {q.total}</div>}
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      {q && (
        <p className="muted">
          {q.count === names.length ? fmt(t('A full school year, {n} days from the day you start. Days you do not use carry over.'), { n: q.validDays })
            : fmt(t('{n} term(s), {days} days from the day you start.'), { n: q.count, days: q.validDays })}
          {q.saved > 0 ? ` ${fmt(t('You save {n}.'), { n: `${q.currency} ${q.saved}` })}` : ''}
        </p>
      )}
    </div>
  )
}
