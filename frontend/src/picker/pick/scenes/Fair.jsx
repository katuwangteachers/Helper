// Balloon pop background (plan "skins", S5): a carnival fair at dusk. Sky with clouds, a ferris wheel turning slowly, tent roofs, far balloons drifting up,
// a string of bunting and bulbs that sways. At the reveal confetti cannons fire and the bunting shakes. Seeded, transform and opacity only.
const R = (n, m) => (Math.imul(n + 17, 2654435761) >>> 0) % m
const COL = ['#e8506e', '#f2b134', '#4fb3e8', '#7fd08a', '#b48be8']
const CLOUDS = Array.from({ length: 4 }, (_, i) => ({ y: 8 + R(i * 5, 30), s: 0.7 + R(i, 6) / 10, t: 70 + R(i * 3, 50), d: -R(i * 7, 90) }))
const FAR = Array.from({ length: 9 }, (_, i) => ({ x: 4 + R(i * 11, 92), s: 2.6 + R(i, 20) / 10, t: 16 + R(i * 3, 12), d: -R(i * 5, 24), c: COL[i % COL.length] }))
const BULBS = Array.from({ length: 13 }, (_, i) => ({ x: 3 + i * 7.8, y: 3.2 + Math.sin((i / 12) * Math.PI) * 6.5, c: COL[i % COL.length], d: -(i % 4) * 0.45 }))
const FLAGS = Array.from({ length: 12 }, (_, i) => ({ x: 6 + i * 7.9, y: 2 + Math.sin(((i + 0.5) / 12) * Math.PI) * 6.4, c: COL[(i + 2) % COL.length], d: -R(i * 3, 20) / 10 }))
const CONF = Array.from({ length: 22 }, (_, i) => ({ x: i < 11 ? 4 + R(i, 10) : 86 + R(i, 10), c: COL[i % COL.length], a: (i < 11 ? 14 : -14) + R(i * 5, 16) - 8, t: 1.8 + R(i * 3, 14) / 10, d: R(i * 7, 8) / 10 }))
const SPOKES = Array.from({ length: 8 }, (_, i) => i * 45)

function Wheel() {
  return (
    <div className="fr-wheel">
      <svg viewBox="0 0 120 150" aria-hidden="true" focusable="false">
        <path d="M60 70L22 148M60 70L98 148" stroke="#2a3558" strokeWidth="4" strokeLinecap="round" />
        <g className="fr-turn">
          <circle cx="60" cy="70" r="46" fill="none" stroke="#3a4876" strokeWidth="2.5" />
          <circle cx="60" cy="70" r="30" fill="none" stroke="#3a4876" strokeWidth="1.5" />
          {SPOKES.map((a) => <line key={a} x1="60" y1="70" x2={60 + 46 * Math.sin((a * Math.PI) / 180)} y2={70 - 46 * Math.cos((a * Math.PI) / 180)} stroke="#3a4876" strokeWidth="1.4" />)}
          {SPOKES.map((a, i) => {
            const x = 60 + 46 * Math.sin((a * Math.PI) / 180); const y = 70 - 46 * Math.cos((a * Math.PI) / 180)
            return <g key={a} transform={`translate(${x} ${y})`}><g className="fr-cab"><path d="M-4 0V3H4V0" fill="none" stroke="#3a4876" strokeWidth="1" /><rect x="-5" y="3" width="10" height="7" rx="2" fill={COL[i % COL.length]} /><rect x="-3" y="4.5" width="6" height="2.6" rx="1" fill="#ffe9a8" opacity="0.8" /></g></g>
          })}
          <circle cx="60" cy="70" r="4" fill="#b08d57" />
        </g>
      </svg>
      <i className="fr-wheel-glow" />
    </div>
  )
}
function Tent({ x, w, c }) {
  return (
    <svg className="fr-tent" style={{ left: `${x}%`, width: `${w}%` }} viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M0 60V28L50 0L100 28V60Z" fill="#141c38" /><path d="M0 28L50 0L100 28Z" fill={c} opacity="0.55" />
      <path d="M0 28L12 60M25 14L34 60M50 0V60M75 14L66 60M100 28L88 60" stroke="#0c1228" strokeWidth="1.6" fill="none" />
    </svg>
  )
}
export default function Fair() {
  return (
    <>
      <div className="fr-sky" />
      <i className="fr-moon" />
      <div className="fr-clouds">{CLOUDS.map((c, i) => <b key={i} style={{ top: `${c.y}%`, '--s': c.s, '--t': `${c.t}s`, '--d': `${c.d}s` }} />)}</div>
      <Wheel />
      <Tent x={48} w={15} c="#e8506e" /><Tent x={72} w={24} c="#4fb3e8" /><Tent x={34} w={10} c="#f2b134" />
      <div className="fr-far">{FAR.map((b, i) => <b key={i} style={{ left: `${b.x}%`, '--s': `${b.s}vmin`, '--t': `${b.t}s`, '--d': `${b.d}s`, '--c': b.c }} />)}</div>
      <div className="fr-bunting">
        <svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 2Q50 14 100 2" fill="none" stroke="#b08d57" strokeWidth="0.35" vectorEffect="non-scaling-stroke" /></svg>
        {FLAGS.map((f, i) => <i key={i} className="fr-flag" style={{ left: `${f.x}%`, top: `${f.y}%`, '--c': f.c, '--d': `${f.d}s` }} />)}
        {BULBS.map((b, i) => <b key={i} className="fr-bulb" style={{ left: `${b.x}%`, top: `${b.y}%`, '--c': b.c, '--d': `${b.d}s` }} />)}
      </div>
      <i className="fr-ground" />
      <div className="fr-conf">{CONF.map((c, i) => <b key={i} style={{ left: `${c.x}%`, '--c': c.c, '--a': `${c.a}deg`, '--t': `${c.t}s`, '--d': `${c.d}s` }} />)}</div>
    </>
  )
}
