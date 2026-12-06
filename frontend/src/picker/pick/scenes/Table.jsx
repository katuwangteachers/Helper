import { SUITS, Suit } from '../art/suits.jsx'

// Card and roulette background (plan "skins", S2): a green felt table under a hanging lamp. The lamp's cone sways a little with dust in it,
// cards and suits drift and turn slowly, chip stacks stand in the corners. At the reveal the lamp steadies and brightens.
const R = (n, m) => (Math.imul(n + 3, 2654435761) >>> 0) % m
const FLOAT = Array.from({ length: 9 }, (_, i) => ({ x: 5 + R(i * 9, 88), y: R(i * 4, 80), s: 5 + R(i, 5), suit: SUITS[i % 4], t: 22 + R(i * 3, 16), d: -R(i * 7, 30), card: i % 3 === 0 }))
const DUST = Array.from({ length: 14 }, (_, i) => ({ x: 34 + R(i * 5, 32), y: 8 + R(i * 3, 80), t: 9 + R(i, 8), d: -R(i * 13, 12) }))
const CHIPS = [['#b23a3a', 4], ['#F3DFB5', 3], ['#2E62AA', 5]]
export default function Table() {
  return (
    <>
      <div className="ta-felt" />
      <div className="ta-float">
        {FLOAT.map((f, i) => (
          <svg key={i} viewBox={f.card ? '0 0 30 42' : '0 0 24 24'} style={{ left: `${f.x}%`, top: `${f.y}%`, width: `${f.s}vmin`, '--t': `${f.t}s`, '--d': `${f.d}s` }} aria-hidden="true" focusable="false">
            {f.card ? (<g><rect x="1" y="1" width="28" height="40" rx="3" fill="#F3DFB5" opacity=".16" stroke="#F3DFB5" strokeWidth="1" strokeOpacity=".35" /><Suit s={f.suit} x={7} y={11} size={16} fill="#F3DFB5" opacity=".4" /></g>) : <Suit s={f.suit} fill="#F3DFB5" opacity=".22" />}
          </svg>
        ))}
      </div>
      <div className="ta-lamp"><i className="ta-cone" />{DUST.map((d, i) => <b key={i} style={{ left: `${d.x}%`, top: `${d.y}%`, '--t': `${d.t}s`, '--d': `${d.d}s` }} />)}</div>
      <svg className="ta-chips" viewBox="0 0 300 60" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
        {[18, 232].map((x, g) => CHIPS.map(([c, n], k) => Array.from({ length: n }, (_, j) => (
          <g key={`${g}${k}${j}`}><ellipse cx={x + k * 20} cy={56 - j * 5} rx="11" ry="4" fill={c} stroke="#0A1A30" strokeWidth=".8" /><ellipse cx={x + k * 20} cy={54.500 - j * 5} rx="11" ry="4" fill={c} /><ellipse cx={x + k * 20} cy={54.500 - j * 5} rx="6" ry="2" fill="none" stroke="#fff" strokeWidth=".7" opacity=".6" /></g>
        ))))}
      </svg>
    </>
  )
}
