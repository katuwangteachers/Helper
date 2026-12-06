// Spotlight background (plan "skins", S4): a theatre stage. Velvet curtains sway at both sides, wooden boards run along the floor, two searchlight
// beams cross with dust in them. At the reveal the curtains open wider and both beams swing onto the middle. Seeded.
const R = (n, m) => (Math.imul(n + 11, 2654435761) >>> 0) % m
const DUST = Array.from({ length: 16 }, (_, i) => ({ x: 14 + R(i * 7, 72), y: 6 + R(i * 3, 78), t: 8 + R(i, 8), d: -R(i * 13, 12) }))
function Curtain({ side }) {
  const folds = Array.from({ length: 7 }, (_, i) => i)
  return (
    <svg className={`th-curtain ${side}`} viewBox="0 0 100 300" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`thV${side}`} x1="0" y1="0" x2="1" y2="0">
          {folds.map((i) => <stop key={i} offset={i / 6} stopColor={i % 2 ? '#7b2740' : '#3d1224'} />)}
        </linearGradient>
        <linearGradient id={`thS${side}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".5" /><stop offset=".3" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".45" /></linearGradient>
      </defs>
      <path d={side === 'l' ? 'M0 0H100V300H0Z' : 'M0 0H100V300H0Z'} fill={`url(#thV${side})`} />
      <rect width="100" height="300" fill={`url(#thS${side})`} />
      <rect y="0" width="100" height="10" fill="#B08D57" opacity=".7" />
    </svg>
  )
}
export default function Theatre() {
  return (
    <>
      <div className="th-back" />
      <i className="th-beam a" /><i className="th-beam b" />
      <div className="th-dust">{DUST.map((d, i) => <b key={i} style={{ left: `${d.x}%`, top: `${d.y}%`, '--t': `${d.t}s`, '--d': `${d.d}s` }} />)}</div>
      <svg className="th-boards" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs><linearGradient id="thWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6b4a2a" /><stop offset="1" stopColor="#2d1d10" /></linearGradient></defs>
        <rect width="400" height="100" fill="url(#thWood)" />
        {[0, 1, 2, 3, 4, 5].map((i) => <line key={i} x1={200 + (i - 2.5) * 14} y1="0" x2={200 + (i - 2.5) * 90} y2="100" stroke="#1a1008" strokeWidth="1.2" opacity=".6" />)}
        {[22, 50, 80].map((y) => <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="#1a1008" strokeWidth="1" opacity=".5" />)}
      </svg>
      <i className="th-pool" />
      <Curtain side="l" /><Curtain side="r" />
      <i className="th-valance" />
    </>
  )
}
