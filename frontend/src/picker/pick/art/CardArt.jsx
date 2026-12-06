import { SUITS, SUIT_RED, Suit } from './suits.jsx'

// Card face and back (plan "skins", S2). The card is 9em x 13em, so the 90 x 130 box fits it exactly.
const INK = '#2B3A55'
const RED = '#B23A3A'

export function CardFaceArt({ i = 0 }) {
  const s = SUITS[i % 4]
  const c = SUIT_RED[s] ? RED : INK
  return (
    <svg className="rk-card-art" viewBox="0 0 90 130" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cfPaper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fffdf6" /><stop offset="1" stopColor="#f3e6c4" /></linearGradient>
        <pattern id="cfGrain" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".5" fill="#b08d57" opacity=".12" /><circle cx="4" cy="4" r=".4" fill="#b08d57" opacity=".1" /></pattern>
      </defs>
      <rect width="90" height="130" rx="9" fill="url(#cfPaper)" />
      <rect width="90" height="130" rx="9" fill="url(#cfGrain)" />
      <rect x="6" y="6" width="78" height="118" rx="5" fill="none" stroke="#B08D57" strokeWidth="1.2" opacity=".7" />
      <g fill={c}>
        <Suit s={s} x={50 - 29} y={44} size={58} opacity=".1" />
        <Suit s={s} x={9} y={10} size={13} />
        <Suit s={s} x={68} y={107} size={13} rot={180} />
        <path d="M9 28h13" stroke={c} strokeWidth="1.4" opacity=".6" /><path d="M68 102h13" stroke={c} strokeWidth="1.4" opacity=".6" />
      </g>
      <path d="M8 118 Q45 104 82 118" fill="none" stroke="#B08D57" strokeWidth=".8" opacity=".5" />
    </svg>
  )
}


// The Katuwang emblem (a still copy of components/BrandLogo.jsx: gold and silver halves in a gold ring on a clock bezel, "K2" drawn as clock hands), drawn in a 120 x 120 box.
const SLATE = '#1E262C'
const pt = (deg, r) => `${(60 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(60 - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`
const TICKS = Array.from({ length: 12 }, (_, i) => { const big = i % 3 === 0; return `M${pt(i * 30, big ? 48.6 : 49.4)}L${pt(i * 30, big ? 52.4 : 51.6)}` }).join('')
const HANDS = ['M30 38V82M30 60L51 40M30 60L53 82', 'M64 47L70 41H82L88 47V54L64 81H90']
function KatuwangMark() {
  return (
    <g>
      <defs>
        <linearGradient id="kwG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F1D77A" /><stop offset=".55" stopColor="#D4AF37" /><stop offset="1" stopColor="#B8932B" /></linearGradient>
        <linearGradient id="kwV" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".55" stopColor="#E2E8F0" /><stop offset="1" stopColor="#A8B2BD" /></linearGradient>
        <clipPath id="kwC"><circle cx="60" cy="60" r="45" /></clipPath>
      </defs>
      <circle cx="60" cy="60" r="55" fill="none" stroke="url(#kwG)" strokeWidth="6" />
      <circle cx="60" cy="60" r="50.5" fill="none" stroke="#5E4A10" strokeWidth="3.4" />
      <path d={TICKS} stroke="#F1D77A" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <circle cx="60" cy="60" r="47.5" fill="none" stroke="url(#kwV)" strokeWidth="2.5" />
      <g clipPath="url(#kwC)"><rect x="15" y="15" width="90" height="90" fill="url(#kwV)" /><path d="M60 15a45 45 0 0 0 0 90z" fill="url(#kwG)" /></g>
      <line x1="60" y1="15" x2="60" y2="105" stroke={SLATE} strokeOpacity=".35" strokeWidth="1.6" />
      {HANDS.map((d) => <path key={d} d={d} fill="none" stroke={SLATE} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />)}
      <circle cx="30" cy="60" r="5" fill="#D4AF37" stroke={SLATE} strokeWidth="2.6" />
      <circle cx="60" cy="5" r="2.7" fill="#FFF3C9" />
    </g>
  )
}

export function CardBackArt() {
  return (
    <svg className="rk-card-art" viewBox="0 0 90 130" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cbBase" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1D4376" /><stop offset="1" stopColor="#0F2440" /></linearGradient>
        <pattern id="cbLat" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0h12v12H0z" fill="none" stroke="#B08D57" strokeWidth=".8" opacity=".55" /><circle cx="6" cy="6" r="1.6" fill="#F3DFB5" opacity=".7" />
        </pattern>
      </defs>
      <rect width="90" height="130" rx="9" fill="url(#cbBase)" />
      <rect x="8" y="8" width="74" height="114" rx="5" fill="url(#cbLat)" stroke="#F3DFB5" strokeWidth="1" opacity=".95" />
      <rect x="8" y="8" width="74" height="114" rx="5" fill="none" stroke="#0F2440" strokeWidth="3" opacity=".35" />
      <circle cx="45" cy="65" r="25" fill="#0F2440" stroke="#F3DFB5" strokeWidth="1.2" />
      <g transform="translate(45 65) scale(.38) translate(-60 -60)"><KatuwangMark /></g>
    </svg>
  )
}
