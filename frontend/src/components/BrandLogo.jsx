import { useId } from 'react'
import './brandLogo.css'

// The Katuwang emblem (brandtheme S2): gold half and silver half inside a gold ring, with "K2" across it, drawn as clock hands (a gold hub where the K's hands meet).
// "A companion that is alive, and keeps time for you." motion: 'loop' (intro, then a calm idle: the clock marker steps once a second),
// 'intro' (plays once), 'work' (heavy work in progress: the clock runs fast, the pulse beats quickly), 'none' (still, no marker).
// Colours match the tokens in styles.css (gold, silver, slate); icon.svg is the same drawing.
const SLATE = '#1E262C'
// Clock bezel: 12 hour ticks (the 12, 3, 6 and 9 are longer) on the dark band, and a marker with a short comet tail that rides the gold ring.
const pt = (deg, r) => `${(60 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(60 - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`
const TICKS = Array.from({ length: 12 }, (_, i) => { const big = i % 3 === 0; return `M${pt(i * 30, big ? 48.6 : 49.4)}L${pt(i * 30, big ? 52.4 : 51.6)}` }).join('')
const TAIL = [[-9, 2.1, 0.55], [-18, 1.6, 0.32], [-27, 1.1, 0.16]].map(([a, r, o]) => ({ a, r, o }))
export default function BrandLogo({ size = 48, motion = 'loop', title = 'Katuwang', className = '' }) {
  const id = useId().replace(/\W/g, '')
  // "K2" drawn as clock hands: the K is a long hand (stem) with two hands leaving one hub; the 2 is straight hand strokes.
  // Two paths, so the K draws first (and the name comes out of it) and then the 2 (and the subtitle comes out of it).
  const LETTERS = [['k', 'M30 38V82M30 60L51 40M30 60L53 82'], ['two', 'M64 47L70 41H82L88 47V54L64 81H90']]
  return (
    <svg className={`kw-logo kw-m-${motion} ${className}`} width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={title}>
      <defs>
        <clipPath id={`${id}c`}><circle cx="60" cy="60" r="45" /></clipPath>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F1D77A" /><stop offset=".55" stopColor="#D4AF37" /><stop offset="1" stopColor="#B8932B" /></linearGradient>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".55" stopColor="#E2E8F0" /><stop offset="1" stopColor="#A8B2BD" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".7" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <filter id={`${id}b`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>
      <circle className="kw-glow" cx="60" cy="60" r="55" fill="#D4AF37" filter={`url(#${id}b)`} />
      <circle className="kw-ring" cx="60" cy="60" r="55" fill="none" stroke={`url(#${id}g)`} strokeWidth="6" pathLength="100" strokeDasharray="100" />
      <circle cx="60" cy="60" r="50.5" fill="none" stroke="#5E4A10" strokeWidth="3.4" />
      <path d={TICKS} stroke="#F1D77A" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <circle cx="60" cy="60" r="47.5" fill="none" stroke={`url(#${id}v)`} strokeWidth="2.5" />
      <g clipPath={`url(#${id}c)`}>
        <rect x="15" y="15" width="90" height="90" fill={`url(#${id}v)`} />
        <g className="kw-fillhalf"><path d="M60 15a45 45 0 0 0 0 90z" fill={`url(#${id}g)`} /></g>
        <rect className="kw-shine" x="-10" y="10" width="26" height="100" fill={`url(#${id}s)`} />
      </g>
      <line className="kw-div" x1="60" y1="15" x2="60" y2="105" stroke={SLATE} strokeOpacity=".35" strokeWidth="1.6" />
      <g className="kw-hand">
        {TAIL.map((t) => { const [x, y] = pt(t.a, 55).split(' '); return <circle key={t.a} cx={x} cy={y} r={t.r} fill="#FFF3C9" opacity={t.o} /> })}
        <circle cx="60" cy="5" r="4.4" fill="#D4AF37" opacity=".45" />
        <circle cx="60" cy="5" r="2.7" fill="#FFF3C9" />
      </g>
      {LETTERS.map(([k, d]) => (
        <g key={k}>
          <path className={`kw-lit kw-lit-${k}`} d={d} fill="none" stroke="#D4AF37" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" filter={`url(#${id}b)`} />
          <path className={`kw-pglow kw-${k}`} d={d} fill="none" stroke="#FFF3C9" strokeOpacity=".75" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" pathLength="100" strokeDasharray="100" filter={`url(#${id}b)`} />
          <path className={`kw-pulse kw-${k}`} d={d} fill="none" stroke={SLATE} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" pathLength="100" strokeDasharray="100" />
        </g>
      ))}
      <circle className="kw-cap" cx="30" cy="60" r="5" fill="#D4AF37" stroke={SLATE} strokeWidth="2.6" />
    </svg>
  )
}
