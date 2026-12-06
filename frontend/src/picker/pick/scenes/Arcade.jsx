// Claw machine background (plan "skins", S3): an arcade hall. Far: two rows of cabinets with blinking screens, reflected in a shiny floor.
// Mid: a neon sign and pixel stars. At the reveal the sign flashes "WIN" and tickets stream out. Seeded; only transform and opacity move.
const R = (n, m) => (Math.imul(n + 11, 2654435761) >>> 0) % m
const COLS = ['#38b6c9', '#d94f7c', '#e6b422', '#a15fe0', '#4ea36f']
const BACK = Array.from({ length: 8 }, (_, i) => ({ x: 8 + i * 112, w: 80, h: 122 + R(i, 3) * 8, c: COLS[R(i * 3, 5)], b: i % 3 }))
const FRONT = Array.from({ length: 5 }, (_, i) => ({ x: 30 + i * 176, w: 124, h: 186 + R(i * 7, 3) * 10, c: COLS[R(i * 5 + 1, 5)], b: (i + 1) % 3 }))
const STARS = Array.from({ length: 16 }, (_, i) => ({ x: 3 + R(i * 7, 94), y: 4 + R(i * 5, 52), s: 0.5 + R(i, 6) / 10, t: 1.8 + R(i * 3, 20) / 10, d: -R(i * 9, 25) / 10 }))
const TICKETS = Array.from({ length: 14 }, (_, i) => ({ x: 4 + i * 7 + R(i, 4), d: R(i * 3, 9) / 10, t: 2.2 + R(i * 5, 12) / 10, r: R(i * 7, 60) - 30, s: 3 + R(i, 2) }))

function Cab({ x, w, h, c, b, y0 }) {
  const top = y0 - h
  return (
    <g transform={`translate(${x} ${top})`}>
      <path d={`M0 ${h}V16Q0 0 14 0H${w - 14}Q${w} 0 ${w} 16V${h}Z`} className="ar-body" />
      <rect x="8" y="6" width={w - 16} height="14" rx="4" className="ar-marq" style={{ fill: c }} />
      <rect x="10" y="26" width={w - 20} height={h * 0.34} rx="5" className="ar-screen-bg" />
      <rect x="12" y="28" width={w - 24} height={h * 0.34 - 4} rx="4" className={`ar-screen ar-blink b${b}`} style={{ fill: c }} />
      <rect x="10" y={26 + h * 0.34 + 10} width={w - 20} height="9" rx="3" className="ar-deck" />
      <circle cx={w * 0.3} cy={26 + h * 0.34 + 14} r="3" style={{ fill: c }} className={`ar-blink b${(b + 1) % 3}`} /><circle cx={w * 0.55} cy={26 + h * 0.34 + 14} r="3" className="ar-btn" />
      <rect x="10" y={h - 16} width={w - 20} height="6" rx="2" className="ar-kick" />
    </g>
  )
}

export default function Arcade() {
  return (
    <>
      <svg className="ar-far" viewBox="0 0 900 360" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        <g id="arRow">
          <g className="ar-back">{BACK.map((c, i) => <Cab key={i} {...c} y0={250} />)}</g>
          <g className="ar-front">{FRONT.map((c, i) => <Cab key={i} {...c} y0={300} />)}</g>
        </g>
        <rect x="0" y="300" width="900" height="60" className="ar-floor" />
        <use href="#arRow" transform="translate(0 600) scale(1 -1)" className="ar-refl" />
        <path d="M0 300H900" className="ar-floor-line" />
      </svg>
      <svg className="ar-sign" viewBox="0 0 220 90" aria-hidden="true" focusable="false">
        <g className="ar-neon">
          <rect x="8" y="8" width="204" height="74" rx="18" className="ar-sign-ring" />
          <text x="110" y="62" textAnchor="middle" className="ar-sign-glow">WIN</text>
          <text x="110" y="62" textAnchor="middle" className="ar-sign-core">WIN</text>
          <path d="M30 28l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" className="ar-sign-star" /><path d="M190 28l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" className="ar-sign-star" />
        </g>
      </svg>
      <div className="ar-stars">{STARS.map((s, i) => <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, '--s': `${s.s}vmin`, '--t': `${s.t}s`, '--d': `${s.d}s` }} />)}</div>
      <div className="ar-tickets">{TICKETS.map((t, i) => <i key={i} style={{ left: `${t.x}%`, '--d': `${t.d}s`, '--t': `${t.t}s`, '--r': `${t.r}deg`, '--s': `${t.s}vmin` }} />)}</div>
    </>
  )
}
