import { useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { HARD_N, orderFromPicks } from '../lib/trBuilderFill.js'
import { STANDINGS, STANDING_TEXT, standingCounts } from '../lib/trBuilderLearners.js'

// builder S7 + S8: before the raw scores are made at random, the teacher can say two things.
// 1. Competencies: which ones the learners found hardest. "Pick" mode: tap up to 3 as Hardest and up to 3 as Easiest. "Rank" mode: all of them in order, with the arrows.
// 2. Learners: how strong each learner of the group is. It starts from the class record, and the teacher can change it for a learner he or she knows better.
// onUse({ mode, hardest, easiest, order }) (order only in Rank mode; { skip: true } when there are no competencies to rank), onSkip() = no competency ranking, onClose().
export default function FillRankDialog({ cands, canRank, initial, replacing, fillLabel, onUse, onSkip, onClose, learners = [], rows = [], overrides = {}, onOverrides, ctxOn = true, onCtxOn, tab: startTab }) {
  const tr = useT()
  const hasLearners = learners.length > 0
  const [tab, setTab] = useState(!canRank || (startTab === 'learners' && hasLearners) ? 'learners' : 'comp')
  const keys = cands.map((c) => c.key)
  const have = (list) => (list || []).filter((k) => keys.includes(k))
  const [mode, setMode] = useState(initial?.order ? 'rank' : 'pick')
  const [hardest, setHardest] = useState(have(initial?.hardest))
  const [easiest, setEasiest] = useState(have(initial?.easiest))
  const [order, setOrder] = useState(() => (initial?.order ? [...have(initial.order), ...keys.filter((k) => !initial.order.includes(k))] : orderFromPicks(keys, have(initial?.hardest), have(initial?.easiest))))
  const byKey = Object.fromEntries(cands.map((c) => [c.key, c]))

  const toggle = (key, which) => {
    const [mine, setMine, other, setOther] = which === 'hard' ? [hardest, setHardest, easiest, setEasiest] : [easiest, setEasiest, hardest, setHardest]
    if (mine.includes(key)) { setMine(mine.filter((k) => k !== key)); return }
    if (mine.length >= HARD_N) return
    setMine([...mine, key]); setOther(other.filter((k) => k !== key))
  }
  const swap = (i, d) => { const o = [...order], j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setOrder(o) }
  const switchTo = (m) => { if (m === 'rank' && mode === 'pick') setOrder(orderFromPicks(keys, hardest, easiest)); setMode(m) }
  const ready = !canRank || mode === 'rank' || hardest.length > 0
  const go = () => onUse(!canRank ? { skip: true } : mode === 'rank' ? { mode, hardest: [], easiest: [], order } : { mode, hardest, easiest, order: null })
  const label = (c) => <span className="fr-name">{c.code ? <small>{c.code}</small> : null}{c.name}<em>{tr('Items')} {c.itemsText}</em></span>
  const setStanding = (id, level) => { const next = { ...overrides }; if (level) next[id] = level; else delete next[id]; onOverrides?.(next) }
  const stand = standingCounts(rows)
  const rowOf = Object.fromEntries(rows.map((r) => [r.id, r]))

  return (
    <Modal title={tr('Make the scores more realistic')} onClose={onClose} wide>
      {canRank && hasLearners && (
        <div className="seg fr-seg" role="group" aria-label={tr('What to set')}>
          <button type="button" className={tab === 'comp' ? 'on' : ''} aria-pressed={tab === 'comp'} onClick={() => setTab('comp')}>{tr('Competencies')}</button>
          <button type="button" className={tab === 'learners' ? 'on' : ''} aria-pressed={tab === 'learners'} onClick={() => setTab('learners')}>{tr('Learners')}</button>
        </div>
      )}
      {tab === 'comp' && canRank && (
        <>
          <p className="muted fr-intro">{tr('Which competencies were the hardest? The raw scores are made so the ones you pick come out with the lowest mastery. The rest follow your order.')}</p>
          <div className="seg fr-seg" role="group" aria-label={tr('How to choose')}>
            <button type="button" className={mode === 'pick' ? 'on' : ''} aria-pressed={mode === 'pick'} onClick={() => switchTo('pick')}>{tr('Pick the hardest')}</button>
            <button type="button" className={mode === 'rank' ? 'on' : ''} aria-pressed={mode === 'rank'} onClick={() => switchTo('rank')}>{tr('Rank them all')}</button>
          </div>
          {mode === 'pick' ? (
            <>
              <ul className="fr-list">
                {cands.map((c) => (
                  <li key={c.key}>
                    {label(c)}
                    <span className="fr-btns">
                      <button type="button" className={`fr-tag bad${hardest.includes(c.key) ? ' on' : ''}`} aria-pressed={hardest.includes(c.key)} disabled={!hardest.includes(c.key) && hardest.length >= HARD_N} onClick={() => toggle(c.key, 'hard')}>{tr('Hardest')}</button>
                      <button type="button" className={`fr-tag good${easiest.includes(c.key) ? ' on' : ''}`} aria-pressed={easiest.includes(c.key)} disabled={!easiest.includes(c.key) && easiest.length >= HARD_N} onClick={() => toggle(c.key, 'easy')}>{tr('Easiest')}</button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="muted fr-count">{tr('Hardest')} {hardest.length}/{HARD_N} · {tr('Easiest')} {easiest.length}/{HARD_N} · {tr('The others stay in the middle.')}</p>
            </>
          ) : (
            <>
              <p className="fr-end">{tr('Hardest')} ↑</p>
              <ol className="fr-list fr-rank">
                {order.map((k, i) => byKey[k] && (
                  <li key={k}>
                    <b className="fr-n">{i + 1}</b>
                    {label(byKey[k])}
                    <span className="fr-btns">
                      <button type="button" className="fr-mv" aria-label={`${tr('Move up')}: ${byKey[k].name}`} disabled={i === 0} onClick={() => swap(i, -1)}>↑</button>
                      <button type="button" className="fr-mv" aria-label={`${tr('Move down')}: ${byKey[k].name}`} disabled={i === order.length - 1} onClick={() => swap(i, 1)}>↓</button>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="fr-end">{tr('Easiest')} ↓</p>
            </>
          )}
        </>
      )}
      {tab === 'learners' && hasLearners && (
        <>
          <label className="fr-check"><input type="checkbox" checked={ctxOn} onChange={(e) => onCtxOn?.(e.target.checked)} /> {tr('Use what the Builder knows about the learners')}</label>
          <p className="muted fr-intro">{tr('Strong learners get more items right and struggling ones fewer, but not every time. The standing comes from the average of the class record. Change it for a learner you know better. Only the totals are made: no score is kept for any learner.')}</p>
          <fieldset className="fr-fs" disabled={!ctxOn}>
            <ul className="fr-list">
              {learners.map((l) => {
                const r = rowOf[l.id] || {}
                return (
                  <li key={l.id}>
                    <span className="fr-name">{l.name}<em>{r.avg !== null && r.avg !== undefined ? `${tr('Class record')}: ${r.avg.toFixed(1)}` : tr('No grades in the class record yet')}</em></span>
                    <select className={`bd-int fr-sel ${r.level === 'STRONG' ? 'good' : r.level === 'STRUGGLING' ? 'bad' : r.level ? 'warn' : ''}${r.set ? ' set' : ''}`} aria-label={`${tr('Standing')}: ${l.name}`} value={r.set || ''} onChange={(e) => setStanding(l.id, e.target.value)}>
                      <option value="">{r.auto ? `${tr('Auto')}: ${tr(STANDING_TEXT[r.auto])}` : tr('Auto: not known')}</option>
                      {STANDINGS.map((s) => <option key={s} value={s}>{tr(STANDING_TEXT[s])}</option>)}
                    </select>
                  </li>
                )
              })}
            </ul>
          </fieldset>
          <p className="muted fr-count">{tr('Strong')} {stand.STRONG} · {tr('Average')} {stand.AVERAGE} · {tr('Struggling')} {stand.STRUGGLING} · {tr('Not known')} {stand.unknown}</p>
        </>
      )}
      {replacing && <p className="muted fr-warn">{tr('This replaces the numbers typed in this group. The levels you set stay.')}</p>}
      <div className="modal-foot">
        {canRank && <button type="button" className="linklike fr-skip" onClick={onSkip}>{tr('Skip the competency ranking')}</button>}
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
        <button type="button" className="btn" disabled={!ready} title={!ready ? tr('Pick at least one competency as Hardest.') : undefined} onClick={go}>{fillLabel}</button>
      </div>
    </Modal>
  )
}
