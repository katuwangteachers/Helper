// Scratch card background (plan "skins", S3): a lucky-draw booth. Far: a striped awning that sways, a string of ticket pennants and shelves of prize boxes.
// Mid: a silver shimmer sweeping across, coins, clovers and stars falling. Near: ticket strips drifting up.
// At the reveal: foil flakes fly out and a gold glow opens behind the card. Seeded; only transform and opacity move.
const R = (n, m) => (Math.imul(n + 13, 2654435761) >>> 0) % m
const STRIPES = Array.from({ length: 12 }, (_, i) => i)
const PENN = Array.from({ length: 14 }, (_, i) => ({ x: 24 + i * 62, y: 70 + Math.sin(i * 0.8) * 9, c: `c${i % 4}` }))
const BOXES = [[50, 0], [140, 1], [250, 2], [650, 1], [760, 0], [850, 2]].map(([x, k], i) => ({ x, k, h: 40 + R(i, 3) * 14 }))
const FALL = Array.from({ length: 15 }, (_, i) => ({ x: 3 + R(i * 7, 94), k: ['coin', 'clover', 'star'][i % 3], s: 2.4 + R(i, 18) / 10, t: 11 + R(i * 3, 9), d: -R(i * 5, 16), sw: 1.5 + R(i, 20) / 10 }))
const STRIPS = Array.from({ length: 6 }, (_, i) => ({ x: i < 3 ? 2 + i * 5 : 80 + (i - 3) * 6, t: 26 + R(i, 10), d: -R(i * 9, 26), r: R(i * 5, 30) - 15 }))
const FLAKES = Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2 + R(i, 20) / 20; const r = 22 + R(i * 3, 26); return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r * 0.7 - 6), s: 0.8 + R(i, 10) / 10, d: R(i * 7, 25) / 100, rot: R(i, 360) } })

const Clover = () => <svg viewBox="-10 -10 20 20" aria-hidden="true" focusable="false"><g className="bo-clv"><circle cx="-3.600" cy="-3.600" r="3.800" /><circle cx="3.600" cy="-3.600" r="3.800" /><circle cx="-3.600" cy="3.600" r="3.800" /><circle cx="3.600" cy="3.600" r="3.800" /></g><path d="M1 5Q4 9 8 9" className="bo-stem" /></svg>
const Star = () => <svg viewBox="-10 -10 20 20" aria-hidden="true" focusable="false"><path d="M0-9L2.400-2.800 9-2.400 3.800 1.800 5.600 8.200 0 4.600-5.600 8.200-3.800 1.800-9-2.400-2.400-2.800Z" className="bo-star" /></svg>

export default function Booth() {
  return (
    <>
      <i className="bo-glow" />
      <svg className="bo-far" viewBox="0 0 900 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        {BOXES.map((b, i) => <g key={i} transform={`translate(${b.x} ${300 - b.h})`} className={`bo-box k${b.k}`}><rect width="62" height={b.h} rx="5" /><rect x="26" width="10" height={b.h} className="bo-rib" /><path d="M31 0C20 -14 8 -4 31 0C54 -4 42 -14 31 0Z" className="bo-rib" /></g>)}
        <rect x="0" y="288" width="900" height="12" className="bo-counter" />
      </svg>
      <svg className="bo-awning" viewBox="0 0 900 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <g className="bo-sway">
          {STRIPES.map((i) => <path key={i} d={`M${i * 75} 0h75v70Q${i * 75 + 37.500} 104 ${i * 75} 70Z`} className={i % 2 ? 'bo-s1' : 'bo-s0'} />)}
          <path d={`M0 0H900V10H0Z`} className="bo-trim" />
          <path d={`M0 70${PENN.map((p) => `L${p.x} ${p.y}`).join('')}L900 70`} className="bo-string" />
          {PENN.map((p, i) => <path key={i} d={`M${p.x - 9} ${p.y}h18l-9 24z`} className={`bo-pen ${p.c}`} />)}
        </g>
      </svg>
      <i className="bo-shimmer" />
      <div className="bo-fall">
        {FALL.map((f, i) => (
          <b key={i} className={`bo-bit ${f.k}`} style={{ left: `${f.x}%`, '--s': `${f.s}vmin`, '--t': `${f.t}s`, '--d': `${f.d}s`, '--sw': `${f.sw}vmin` }}>
            {f.k === 'clover' ? <Clover /> : f.k === 'star' ? <Star /> : null}
          </b>
        ))}
      </div>
      <div className="bo-strips">{STRIPS.map((s, i) => <i key={i} style={{ left: `${s.x}%`, '--t': `${s.t}s`, '--d': `${s.d}s`, '--r': `${s.r}deg` }} />)}</div>
      <div className="bo-flakes">{FLAKES.map((f, i) => <i key={i} style={{ '--dx': `${f.dx}vmin`, '--dy': `${f.dy}vmin`, '--s': f.s, '--d': `${f.d}s`, '--r': `${f.rot}deg` }} />)}</div>
    </>
  )
}
