// RC5 (plan "skins", Race v2): the grandstand and the audience at the finish, a different crowd for each place.
// Three rows of seeded figures (each row is one moving group, so only a few things move), three photographers with a flash, and confetti.
// They sit calm and bob; when the leader is about 30 em from the line the rows stand up (`ct` = that moment as a share of the run, from the winner's
// samples, see `standAt`); at the reveal they jump, the cameras flash and the confetti flies. Transform and opacity only. Same seed, same crowd.
import './raceCrowd.css'
import { hashSeed, seeded } from './skins.js'

const ROWS = [{ y: 112, d: '0s' }, { y: 128, d: '-0.5s' }, { y: 144, d: '-1s' }]
const CONF = ['#e04a4a', '#f3dfb5', '#4682dc', '#2ea05a', '#e8c98a', '#fff']

// One figure per kind, drawn at (x, y) = its feet. `c` = a colour shade for variety.
const KINDS = {
  savanna: [
    (x, y, c) => (<g><ellipse cx={x} cy={y - 7} rx="4" ry="7" fill={c} /><circle cx={x} cy={y - 15.5} r="3.6" fill={c} /><circle cx={x - 1.6} cy={y - 16} r="1.1" fill="#3a2c1c" /><circle cx={x + 1.6} cy={y - 16} r="1.1" fill="#3a2c1c" /><ellipse cx={x} cy={y - 5} rx="2.4" ry="3.6" fill="#f2e2c0" /></g>),
    (x, y, c) => (<g><rect x={x - 1.6} y={y - 22} width="3.2" height="16" rx="1.6" fill={c} /><ellipse cx={x} cy={y - 5} rx="4.6" ry="5" fill={c} /><circle cx={x} cy={y - 22} r="2.8" fill={c} /><path d={`M${x - 2} ${y - 24} l-2 -3 l3 1 z M${x + 2} ${y - 24} l2 -3 l-3 1 z`} fill="#6b4a2a" /></g>),
  ],
  farm: [
    (x, y, c) => (<g><ellipse cx={x} cy={y - 6} rx="4.6" ry="6" fill={c} /><circle cx={x} cy={y - 14.5} r="3.3" fill={c} /><circle cx={x - 0.8} cy={y - 17.6} r="1.3" fill="#e04a4a" /><circle cx={x + 0.9} cy={y - 17.8} r="1.3" fill="#e04a4a" /><path d={`M${x + 2.8} ${y - 14.8} l3 1 l-3 1.2 z`} fill="#f0a030" /><circle cx={x + 1} cy={y - 15} r="0.8" fill="#222" /></g>),
    (x, y, c) => (<g><ellipse cx={x} cy={y - 6} rx="4.2" ry="6" fill={c} /><circle cx={x} cy={y - 14} r="3.3" fill={c} /><path d={`M${x - 2.4} ${y - 16} l-1.8 -4 l3 1.6 z M${x + 2.4} ${y - 16} l1.8 -4 l-3 1.6 z`} fill="#8a6a48" /><ellipse cx={x} cy={y - 12.4} rx="1.8" ry="1.2" fill="#f0c8b0" /></g>),
  ],
  pond: [
    (x, y, c) => (<g><ellipse cx={x} cy={y - 5} rx="4" ry="5" fill={c} /><rect x={x - 0.9} y={y - 20} width="1.8" height="14" rx="0.9" fill={c} /><circle cx={x} cy={y - 20.5} r="2.4" fill={c} /><path d={`M${x + 2} ${y - 20.5} l6 0.8 l-6 1 z`} fill="#e8b830" /></g>),
    (x, y, c) => (<g><ellipse cx={x} cy={y - 5.5} rx="5" ry="5.5" fill={c} /><circle cx={x - 2.6} cy={y - 11.5} r="2.2" fill="#fff" /><circle cx={x + 2.6} cy={y - 11.5} r="2.2" fill="#fff" /><circle cx={x - 2.6} cy={y - 11.5} r="1" fill="#222" /><circle cx={x + 2.6} cy={y - 11.5} r="1" fill="#222" /><path d={`M${x - 2.6} ${y - 4} q2.6 2.2 5.2 0`} stroke="#2a4a2a" strokeWidth="0.9" fill="none" /></g>),
  ],
  arctic: [
    (x, y, c) => (<g><ellipse cx={x} cy={y - 7} rx="4.4" ry="7" fill={c} /><ellipse cx={x} cy={y - 6} rx="2.6" ry="5" fill="#f4f7fa" /><circle cx={x} cy={y - 15} r="3" fill={c} /><path d={`M${x + 0.5} ${y - 14.8} l3.4 0.9 l-3.4 0.9 z`} fill="#f0a030" /><circle cx={x - 0.6} cy={y - 15.6} r="0.8" fill="#fff" /></g>),
    (x, y, c) => (<g><circle cx={x} cy={y - 4.5} r="4.6" fill="#f4f7fa" /><circle cx={x} cy={y - 12} r="3.3" fill="#f4f7fa" /><circle cx={x - 1.1} cy={y - 12.6} r="0.6" fill="#222" /><circle cx={x + 1.1} cy={y - 12.6} r="0.6" fill="#222" /><path d={`M${x} ${y - 11.6} l2.6 0.8 l-2.6 0.4 z`} fill="#f08a30" /><rect x={x - 3.4} y={y - 9.4} width="6.8" height="1.6" fill={c} /></g>),
  ],
}
const SHADES = {
  savanna: ['#c9a36a', '#b58a52', '#d8b784'], farm: ['#f4f1e6', '#ece2c8', '#c9a074'],
  pond: ['#8fa6bd', '#6fa86e', '#a7b8c8'], arctic: ['#26324a', '#3a4a66', '#1d2a40'],
}

export default function Crowd({ h, seq, ct = 0.85 }) {
  const kinds = KINDS[h] || KINDS.savanna; const shades = SHADES[h] || SHADES.savanna
  const r = seeded(hashSeed(`${seq}|crowd|${h}`))
  const rows = ROWS.map((row) => {
    const n = 19 + Math.floor(r() * 3)
    return Array.from({ length: n }, (_, i) => ({ x: 12 + (i / (n - 1)) * 276 + (r() - 0.5) * 4, k: r() < 0.62 ? 0 : 1, c: shades[Math.floor(r() * shades.length)], dx: r() * 0.6 }))
  })
  const cams = [70, 150, 232].map((x, i) => ({ x: x + Math.round((r() - 0.5) * 16), d: `${(i * 0.37).toFixed(2)}s` }))
  const conf = Array.from({ length: 16 }, (_, i) => ({ x: 20 + i * 17 + r() * 8, c: CONF[i % CONF.length], dx: (r() - 0.5) * 70, dy: -(55 + r() * 60), rot: Math.round((r() - 0.5) * 720), d: `${(r() * 0.5).toFixed(2)}s` }))
  return (
    <svg className="rc-crowd" style={{ left: 'calc(var(--L, 420em) - 15em)', '--ct': ct }} width="30em" height="34em" viewBox="0 0 300 340" aria-hidden="true" focusable="false" overflow="visible">
      <rect className="rc-gs" x="2" y="92" width="296" height="60" rx="3" />
      {ROWS.map((row, ri) => <rect key={ri} className="rc-gb" x="2" y={row.y + 1} width="296" height="3" />)}
      {rows.map((row, ri) => (
        <g key={ri} className="rc-cs fx" style={{ '--d': `${ri * 0.12}s` }}>
          <g className="rc-cb fx" style={{ '--d': ROWS[ri].d }}>
            {row.map((f, i) => <g key={i} style={{ transform: `translateX(${f.dx}px)` }}>{kinds[f.k](f.x, ROWS[ri].y, f.c)}</g>)}
          </g>
        </g>
      ))}
      {cams.map((c, i) => (
        <g key={i} className="rc-ph">
          <rect x={c.x - 4} y="148" width="8" height="12" rx="2" fill="#16294a" /><rect x={c.x - 6} y="150" width="12" height="7" rx="1.5" fill="#2b3a52" /><circle cx={c.x} cy="153.5" r="2.2" fill="#9ab4d0" />
          <circle className="rc-fl fx" style={{ '--d': c.d }} cx={c.x + 6} cy="150" r="7" fill="#fff" />
        </g>
      ))}
      {conf.map((p, i) => <rect key={i} className="rc-cf fx" style={{ '--dx': `${p.dx.toFixed(0)}px`, '--dy': `${p.dy.toFixed(0)}px`, '--rot': `${p.rot}deg`, '--d': p.d }} x={p.x} y="104" width="4" height="7" fill={p.c} />)}
    </svg>
  )
}
