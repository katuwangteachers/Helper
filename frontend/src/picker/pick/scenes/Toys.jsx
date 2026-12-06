// Gacha background (plan "skins", S3): a toy shop corner. Far: shelves of soft toys and two capsule machines. Mid: a string of pastel lights that sways and twinkles.
// Near: capsules rolling along a ledge, sparkles. At the reveal: a rainbow ring bursts and capsules float up and pop. Seeded; only transform and opacity move.
const R = (n, m) => (Math.imul(n + 5, 2654435761) >>> 0) % m
const SHELVES = [92, 172, 252]
const KINDS = ['bear', 'block', 'duck', 'robot', 'ball', 'rocket']
const TOYS = SHELVES.flatMap((y, r) => Array.from({ length: 7 }, (_, i) => ({ x: 30 + i * 125 + R(r * 7 + i, 40), y, k: KINDS[R(r * 3 + i * 5, KINDS.length)], c: `c${R(r + i * 3, 5)}` })))
const LIGHTS = Array.from({ length: 15 }, (_, i) => ({ x: 20 + i * 62, y: 14 + Math.sin(i * 0.9) * 8 + 10, c: `c${i % 5}`, t: 1.6 + R(i, 14) / 10, d: -R(i * 3, 20) / 10 }))
const ROLL = Array.from({ length: 6 }, (_, i) => ({ c: `c${(i * 2) % 5}`, t: 20 + R(i, 10), d: -i * 4.2, s: 5 + R(i * 3, 3) }))
const SPARK = Array.from({ length: 10 }, (_, i) => ({ x: 6 + R(i * 11, 88), y: 8 + R(i * 7, 66), s: 1.6 + R(i, 20) / 10, t: 2.4 + R(i * 5, 20) / 10, d: -R(i * 9, 30) / 10 }))
const POPS = Array.from({ length: 7 }, (_, i) => ({ x: 8 + i * 13 + R(i, 4), c: `c${i % 5}`, d: i * 0.12, s: 6 + R(i * 3, 4) }))
const RINGS = ['c0', 'c1', 'c2', 'c3', 'c4']

function Toy({ k, x, y, c }) {
  const cls = `to-toy ${c}`
  return (
    <g transform={`translate(${x} ${y})`} className={cls}>
      {k === 'bear' && <><circle cx="0" cy="-26" r="16" /><circle cx="-13" cy="-40" r="6" /><circle cx="13" cy="-40" r="6" /><ellipse cx="0" cy="-5" rx="14" ry="12" /></>}
      {k === 'block' && <><rect x="-16" y="-32" width="32" height="32" rx="4" /><rect x="-16" y="-52" width="32" height="20" rx="4" opacity=".8" /></>}
      {k === 'duck' && <><ellipse cx="0" cy="-10" rx="20" ry="12" /><circle cx="14" cy="-28" r="10" /><path d="M23 -28l12 3-12 4z" className="to-beak" /></>}
      {k === 'robot' && <><rect x="-14" y="-30" width="28" height="30" rx="5" /><rect x="-11" y="-48" width="22" height="16" rx="4" /><rect x="-2" y="-58" width="4" height="10" /></>}
      {k === 'ball' && <><circle cx="0" cy="-17" r="17" /><path d="M-17 -17h34" className="to-seam" /></>}
      {k === 'rocket' && <><path d="M0 -62C14 -46 14 -22 10 -4H-10C-14 -22 -14 -46 0 -62Z" /><path d="M-10 -14L-22 0H-10ZM10 -14L22 0H10Z" opacity=".75" /></>}
    </g>
  )
}

export default function Toys() {
  return (
    <>
      <svg className="to-far" viewBox="0 0 900 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        {SHELVES.map((y) => <g key={y}><rect x="0" y={y} width="900" height="9" className="to-plank" /><rect x="0" y={y + 9} width="900" height="5" className="to-plank-s" /></g>)}
        {TOYS.map((t, i) => <Toy key={i} {...t} />)}
        {[60, 820].map((x) => (
          <g key={x} transform={`translate(${x} 130)`} className="to-mach">
            <rect x="-34" y="40" width="68" height="120" rx="10" /><circle cx="0" cy="20" r="34" className="to-dome" /><rect x="-14" y="110" width="28" height="22" rx="5" className="to-slot" />
            {[[-12, 10], [10, 4], [-2, 24], [14, 26], [-18, 28]].map(([dx, dy], i) => <circle key={i} cx={dx} cy={dy} r="7" className={`c${(i + 1) % 5}`} />)}
          </g>
        ))}
      </svg>
      <svg className="to-lights" viewBox="0 0 900 60" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
        <path d={`M0 18${LIGHTS.map((l) => `L${l.x} ${l.y - 4}`).join('')}L900 22`} className="to-wire" />
        {LIGHTS.map((l, i) => <g key={i} transform={`translate(${l.x} ${l.y})`}><path d="M0 -4v4" className="to-wire" /><circle r="6" cy="7" className={`to-bulb ${l.c}`} style={{ '--t': `${l.t}s`, '--d': `${l.d}s` }} /></g>)}
      </svg>
      <div className="to-ledge">
        {ROLL.map((r, i) => <i key={i} className={`to-roll ${r.c}`} style={{ '--t': `${r.t}s`, '--d': `${r.d}s`, '--s': `${r.s}vmin` }} />)}
      </div>
      <div className="to-sparks">
        {SPARK.map((s, i) => <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, '--s': `${s.s}vmin`, '--t': `${s.t}s`, '--d': `${s.d}s` }} />)}
      </div>
      <div className="to-rings">{RINGS.map((c, i) => <i key={c} className={c} style={{ '--i': i }} />)}</div>
      <div className="to-pops">{POPS.map((p, i) => <i key={i} className={`to-pop ${p.c}`} style={{ left: `${p.x}%`, '--d': `${p.d}s`, '--s': `${p.s}vmin` }} />)}</div>
    </>
  )
}
