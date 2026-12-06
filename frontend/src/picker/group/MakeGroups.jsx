import { useT } from '../../components/LangContext.jsx'
import { dealtSoFar } from './groupRun.js'
import { groupLabel } from './groupTools.js'
import { GSKINS, effectiveGskin, groupHue } from './groupSkins.js'
import { SPEEDS } from '../pick/skins.js'
import SkinIcon from '../pick/skinIcons.jsx'
import { Icon } from '../../components/Icons.jsx'
import '../pick/recitation.css'

// The board on the stage: one paper card per group; tap an item, then another, to swap them.
export function GroupBoard({ g, names }) {
  const tr = useT()
  const shown = dealtSoFar(g.groups, g.round)
  return (
    <div className="pk-board" role="group" aria-label={tr('Groups')}>
      {shown.map((ids, gi) => (
        <div className="pk-gb" key={gi} style={{ '--gc': groupHue(gi + 1), '--i': gi }}>
          <h4 className="pk-gb-title">{tr(groupLabel(g.word, gi).split(' ')[0])} {gi + 1}</h4>
          <ul>
            {ids.map((id, i) => {
              const on = g.sel && g.sel.g === gi && g.sel.i === i
              return <li key={id}><button type="button" className={`pk-gi${on ? ' on' : ''}`} aria-pressed={!!on} disabled={g.phase !== 'dealt'} onClick={() => g.tap({ g: gi, i })}>{names.get(id) || ''}</button></li>
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

// Under the stage: Deal, the setup (by size or by number, the group word) and what it will make.
export default function GroupControls({ g, style, still, locked = false, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const s = g.sum
  const line = g.plan.error ? tr(g.plan.error)
    : s.n === 1 ? fmt('One group of {size}', { size: s.size })
    : s.even ? fmt('{n} groups of {size}', { n: s.n, size: s.size }) : fmt('{n} groups of {small} or {size}', { n: s.n, size: s.size, small: s.small })
  return (
    <div className="pk-controls card swap-in">
      <div className="pk-buttons pk-gsetup">
        <button type="button" className="btn sm pk-primary" disabled={locked || !g.canDeal} title={locked ? tr('Premium feature. Open the License page to try Premium free.') : undefined} onClick={g.doDeal}>{locked && <Icon name="lock" size={14} />} {tr(g.groups ? 'Deal again' : 'Deal groups')}</button>
        <button type="button" className="btn secondary sm" disabled={!g.groups || g.dealing} onClick={g.doClear}>{tr('Clear groups')}</button>
        <button type="button" className="btn secondary sm" disabled={!g.canPreview} onClick={g.doPreview}>{tr('Preview')}</button>
        <span className="pk-sp" />
        <div className="seg" role="group" aria-label={tr('How to split')}>
          <button type="button" className={g.by === 'size' ? 'on' : ''} aria-pressed={g.by === 'size'} onClick={() => g.setBy('size')}>{tr('By size')}</button>
          <button type="button" className={g.by === 'count' ? 'on' : ''} aria-pressed={g.by === 'count'} onClick={() => g.setBy('count')}>{tr('By number')}</button>
        </div>
        <label className="picker-list"><span className="picker-list-label">{tr(g.by === 'size' ? 'Items per group' : 'Number of groups')}</span>
          <input type="number" min="1" value={g.value} onChange={(e) => g.setValue(e.target.value)} />
        </label>
        <label className="picker-list"><span className="picker-list-label">{tr('Group name')}</span>
          <select value={g.word} onChange={(e) => g.setWord(e.target.value)}>{['Group', 'Team', 'Table'].map((w) => <option key={w} value={w}>{tr(w)}</option>)}</select>
        </label>
      </div>
      <div className="pk-style">
        <div className="pt-rc-skins" role="radiogroup" aria-label={tr('Style')}>
          {GSKINS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={style.gskin === k.id} className={`pt-rc-skin${style.gskin === k.id ? ' is-on' : ''}`} onClick={() => style.setGskin(k.id)}>
              <SkinIcon id={k.id} />{tr(k.name)}
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label={tr('Speed')}>
          {SPEEDS.map((v) => <button key={v.id} type="button" className={style.speed === v.id ? 'on' : ''} aria-pressed={style.speed === v.id} onClick={() => style.setSpeed(v.id)}>{tr(v.name)}</button>)}
        </div>
        {locked && (
          <p className="muted pk-style-note pk-premium-note">
            {tr('Making groups is a Premium feature. You can still look at the page and Preview the styles.')}
            {onGo && <> <button type="button" className="btn secondary sm" onClick={() => onGo('license')}>{tr('Get Premium')}</button></>}
          </p>
        )}
        {still && effectiveGskin(style.gskin, true) !== style.gskin && <p className="muted pk-style-note">{tr('Calm and Effects off show the plain name plate.')}</p>}
      </div>
      <p className="muted pk-left">{line}{g.phase === 'dealt' ? ` - ${tr('Tap an item, then another to swap.')}` : ''}</p>
    </div>
  )
}
