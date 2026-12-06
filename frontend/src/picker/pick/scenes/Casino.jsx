// Slot machine background (plan "skins", S2): a casino floor at night. Far: rows of other machines blinking. Mid: neon bokeh and a marquee of
// chasing bulbs. Near: coins rising, a light sweep. At the reveal the bulbs go solid and the floor flashes gold. Seeded, so the same every time.
const R = (n, m) => (Math.imul(n + 7, 2654435761) >>> 0) % m
const MACHINES = Array.from({ length: 9 }, (_, i) => i)
const BOKEH = Array.from({ length: 16 }, (_, i) => ({ x: R(i * 3, 96), y: R(i * 5 + 1, 70), s: 5 + R(i * 7, 9), c: ['#d94f7c', '#e6b422', '#38b6c9', '#a15fe0'][i % 4], t: 7 + R(i, 6), d: -R(i * 11, 9) }))
const COINS = Array.from({ length: 12 }, (_, i) => ({ x: 4 + R(i * 13, 92), s: 1.4 + (R(i * 5, 8) / 10), t: 9 + R(i, 8), d: -R(i * 3, 14) }))
export default function Casino() {
  return (
    <>
      <svg className="ca-far" viewBox="0 0 900 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        <defs><linearGradient id="caBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#24406a" /><stop offset="1" stopColor="#0c1a30" /></linearGradient></defs>
        {MACHINES.map((i) => {
          const x = i * 100 + 6; const h = 150 + R(i, 4) * 14
          return (
            <g key={i} transform={`translate(${x} ${300 - h})`}>
              <rect width="88" height={h} rx="10" fill="url(#caBody)" stroke="#B08D57" strokeWidth="1.5" opacity=".9" />
              <rect x="10" y="12" width="68" height="16" rx="4" fill="#e6b422" opacity=".5" className={`ca-blink b${i % 3}`} />
              <rect x="12" y="38" width="64" height="40" rx="5" fill="#050d18" /><rect x="12" y="38" width="21" height="40" fill="#F3DFB5" opacity=".3" className={`ca-blink b${(i + 1) % 3}`} />
              <rect x="34" y="38" width="21" height="40" fill="#F3DFB5" opacity=".2" /><rect x="56" y="38" width="20" height="40" fill="#F3DFB5" opacity=".3" className={`ca-blink b${(i + 2) % 3}`} />
              <circle cx="44" cy="100" r="5" fill="#d94f7c" opacity=".7" className={`ca-blink b${i % 3}`} /><rect x="22" y="118" width="44" height="8" rx="3" fill="#0A1A30" />
            </g>
          )
        })}
      </svg>
      <div className="ca-bokeh">
        {BOKEH.map((b, i) => <i key={i} style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.s}vmin`, height: `${b.s}vmin`, '--c': b.c, '--t': `${b.t}s`, '--d': `${b.d}s` }} />)}
      </div>
      <div className="ca-marquee">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>
      <div className="ca-coins">
        {COINS.map((c, i) => <i key={i} style={{ left: `${c.x}%`, '--s': `${c.s}vmin`, '--t': `${c.t}s`, '--d': `${c.d}s` }} />)}
      </div>
      <i className="ca-sweep" />
      <i className="ca-flash" />
    </>
  )
}
