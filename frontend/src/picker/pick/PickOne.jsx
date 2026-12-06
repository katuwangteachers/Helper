import { useT } from '../../components/LangContext.jsx'
import { HABITATS, SKINS, SPEEDS, effectiveSkin } from './skins.js'
import SkinIcon from './skinIcons.jsx'
import { Icon } from '../../components/Icons.jsx'
import { FREE_PICK_SKINS } from '../../lib/tier.js'
import './recitation.css'

// The stage (picker S19, the reference Spotlight screen): a ringing "?" while waiting, the name flashing, then a gold shine and a burst.
const BURST = Array.from({ length: 22 }, (_x, n) => {
  const a = (n / 22) * Math.PI * 2 + (n % 2 ? 0.12 : -0.08); const d = 150 + (n % 4) * 55
  return { '--x': `${Math.round(Math.cos(a) * d)}px`, '--y': `${Math.round(Math.sin(a) * d * 0.8)}px`, '--r': `${(n * 67) % 360}deg`, '--c': ['#D4AF37', '#F1D77A', '#A8B2BD', '#4C8DD9'][n % 4], '--dl': `${(n % 5) * 40}ms` }
})
export function Plate({ phase, shown }) {
  const tr = useT()
  return (
    <div className={`pk-plate ${phase}`}>
      {phase === 'idle' ? null : (
        <div className="pk-who" aria-hidden="true">
          {phase === 'revealed' && <span className="pk-burst" key={shown}>{BURST.map((st, n) => <i key={n} style={st} />)}</span>}
          <span className="pk-plate-text" key={shown}>{shown}</span>
          {phase === 'revealed' && <i className="pk-rule" />}
          {phase === 'revealed' && <span className="pk-tag">{tr('Picked')}</span>}
        </div>
      )}
      <p className="dong-said" role="status">{phase === 'revealed' ? `${tr('Picked:')} ${shown}` : ''}</p>
    </div>
  )
}

// The buttons under the stage: Pick, Put back, Start over, repeats switch, what is left, earlier picks.
export default function PickControls({ pk, style, still, premium = true, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  return (
    <div className="pk-controls card swap-in">
      <div className="pk-buttons">
        <button type="button" className="btn sm pk-primary" disabled={!pk.canPick} onClick={pk.doPick}>{tr('Pick')}</button>
        <button type="button" className="btn secondary sm" disabled={!pk.canPutBack} onClick={pk.doPutBack}>{tr('Put last pick back')}</button>
        <button type="button" className="btn secondary sm" disabled={!pk.canStartOver} onClick={pk.doStartOver}>{tr('Start over')}</button>
        <label className="picker-switch"><input type="checkbox" checked={pk.st.repeats} onChange={(e) => pk.setRepeats(e.target.checked)} /> {tr('Allow repeats')}</label>
        <span className="pk-sp" />
        {style.skin === 'race' && (
          <label className="picker-list picker-inline"><span className="picker-list-label">{tr('Place')}</span>
            <select value={style.animal} onChange={(e) => style.setAnimal(e.target.value)}>{HABITATS.map((h) => <option key={h.id} value={h.id}>{tr(h.name)}</option>)}</select>
          </label>
        )}
        {style.skin === 'race' && (
          <label className="picker-list picker-inline"><span className="picker-list-label">{tr('Racers')}</span>
            <select value={style.racers} onChange={(e) => style.setRacers(e.target.value)}>{Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
        )}
        {style.skin === 'race' && <label className="picker-switch"><input type="checkbox" checked={style.twist} onChange={(e) => style.setTwist(e.target.checked)} /> {tr('Plot twist')}</label>}
        <div className="seg" role="group" aria-label={tr('Speed')}>
          {SPEEDS.map((v) => <button key={v.id} type="button" className={style.speed === v.id ? 'on' : ''} aria-pressed={style.speed === v.id} onClick={() => style.setSpeed(v.id)}>{tr(v.name)}</button>)}
        </div>
        <button type="button" className="btn secondary sm" disabled={!pk.canPreview} onClick={pk.doPreview}>{tr('Preview')}</button>
      </div>
      <div className="pk-style">
        <div className="pt-rc-skins" role="radiogroup" aria-label={tr('Style')}>
          {SKINS.map((k) => {
            const shut = !premium && !FREE_PICK_SKINS.includes(k.id)
            return (
              <button key={k.id} type="button" role="radio" aria-checked={style.skin === k.id} className={`pt-rc-skin${style.skin === k.id ? ' is-on' : ''}${shut ? ' is-locked' : ''}`} title={shut ? tr('Premium style. You can Preview it. Choose Instant or Scratch card to pick.') : undefined} onClick={() => style.setSkin(k.id)}>
                <SkinIcon id={k.id} />{tr(k.name)}{shut && <span className="pk-skin-lock"><Icon name="lock" size={12} /></span>}
              </button>
            )
          })}
        </div>
        {!premium && (
          <p className="muted pk-style-note pk-premium-note">
            {tr(FREE_PICK_SKINS.includes(style.skin) ? 'Free: Instant and Scratch card. The other styles are Premium; you can still Preview them.' : 'Premium style. You can Preview it. Choose Instant or Scratch card to pick.')}
            {onGo && <> <button type="button" className="btn secondary sm" onClick={() => onGo('license')}>{tr('Get Premium')}</button></>}
          </p>
        )}
        {still && effectiveSkin(style.skin, true) !== style.skin && <p className="muted pk-style-note">{tr('Calm and Effects off show the plain name plate.')}</p>}
      </div>
      <p className="muted pk-left">
        {pk.on === 0 ? '' : pk.st.repeats ? fmt('All {n} items stay in play.', { n: pk.on }) : fmt('{n} left in this round', { n: pk.left })}
        {pk.earlier.length > 0 && <> - {tr('Earlier picks')}: {pk.earlier.join(', ')}</>}
      </p>
    </div>
  )
}
