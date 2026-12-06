// Gacha capsule machine art (plan "skins", S3): glass dome with reflections, chrome knob with grip lines, a plate with coin slot, rivets.
// Three small SVGs: DomeArt (inside .rk-dome), BodyArt (inside .rk-cap-body), Knob (inside .rk-crank). Gradient ids start with "gc".
const GRIPS = Array.from({ length: 12 }, (_, i) => i * 30)
const RIV = [[12, 12], [248, 12], [12, 108], [248, 108]]

export function DomeArt() {
  return (
    <svg className="rk-dome-art" viewBox="0 0 230 230" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="gcRef" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".75" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <radialGradient id="gcDomeShade" cx="50%" cy="46%" r="52%"><stop offset=".72" stopColor="#0A1A30" stopOpacity="0" /><stop offset="1" stopColor="#0A1A30" stopOpacity=".42" /></radialGradient>
      </defs>
      <circle cx="115" cy="115" r="115" fill="url(#gcDomeShade)" />
      <path d="M30 120C24 78 52 38 96 26C70 48 52 82 52 124C46 126 36 124 30 120Z" fill="url(#gcRef)" />
      <path d="M176 44C198 62 208 88 206 112C196 94 186 74 170 58Z" fill="#fff" opacity=".22" />
      <ellipse cx="170" cy="190" rx="26" ry="7" fill="#fff" opacity=".14" transform="rotate(-24 170 190)" />
      <path d="M40 176Q115 232 190 176" fill="none" stroke="#fff" strokeWidth="2" opacity=".18" strokeLinecap="round" />
      <path className="gc-tw" d="M64 52l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff" />
      <path className="gc-tw t2" d="M186 150l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff" />
    </svg>
  )
}

export function BodyArt() {
  return (
    <svg className="rk-cap-art" viewBox="0 0 260 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="gcPlate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F3DFB5" /><stop offset=".5" stopColor="#B08D57" /><stop offset="1" stopColor="#6F5430" /></linearGradient>
        <linearGradient id="gcSteel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#56657b" /><stop offset=".3" stopColor="#f2f6fb" /><stop offset=".6" stopColor="#9fb0c5" /><stop offset="1" stopColor="#56657b" /></linearGradient>
        <radialGradient id="gcRivet" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#fff" /><stop offset=".5" stopColor="#aebbd0" /><stop offset="1" stopColor="#4a5568" /></radialGradient>
        <pattern id="gcDia" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M8 1 15 8 8 15 1 8z" fill="none" stroke="#F3DFB5" strokeWidth=".6" opacity=".1" /></pattern>
      </defs>
      <rect width="260" height="120" fill="url(#gcDia)" />
      <path d="M8 4C80 0 180 0 252 4" fill="none" stroke="#fff" strokeWidth="1.6" opacity=".3" strokeLinecap="round" />
      <rect x="0" y="104" width="260" height="16" fill="#000" opacity=".22" />
      <rect x="20" y="16" width="62" height="30" rx="6" fill="#0A1A30" stroke="url(#gcPlate)" strokeWidth="2" />
      {[36, 51, 66].map((x) => <path key={x} d={`M${x} 26l2.600 5.600 6 .7-4.400 4.100 1.100 6-5.300-3-5.300 3 1.100-6-4.400-4.100 6-.7z`} fill="#F3DFB5" opacity=".85" transform="scale(.82) translate(8 6)" />)}
      <rect x="216" y="10" width="34" height="56" rx="7" fill="url(#gcPlate)" stroke="#6F5430" strokeWidth="1.5" />
      <rect x="219" y="13" width="28" height="50" rx="5" fill="none" stroke="#fff" strokeWidth=".8" opacity=".4" />
      <circle cx="233" cy="20" r="4.500" fill="none" stroke="#4A3210" strokeWidth="1.2" opacity=".7" /><path d="M233 17.500v5M231 20h4" stroke="#4A3210" strokeWidth="1" opacity=".7" />
      <rect x="76" y="74" width="108" height="36" rx="9" fill="#0A1A30" stroke="url(#gcSteel)" strokeWidth="3" />
      <rect x="80" y="77" width="100" height="5" rx="2.500" fill="#fff" opacity=".12" />
      {RIV.map(([x, y], i) => <g key={i}><circle cx={x} cy={y + 1} r="4.500" fill="#000" opacity=".4" /><circle cx={x} cy={y} r="4" fill="url(#gcRivet)" /></g>)}
    </svg>
  )
}

export function Knob() {
  return (
    <svg className="rk-knob" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="gcKnob" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#ffffff" /><stop offset=".45" stopColor="#aebbd0" /><stop offset="1" stopColor="#4a5568" /></radialGradient>
        <radialGradient id="gcKnobIn" cx="38%" cy="32%" r="80%"><stop offset="0" stopColor="#F3DFB5" /><stop offset=".55" stopColor="#B08D57" /><stop offset="1" stopColor="#6F5430" /></radialGradient>
      </defs>
      <circle cx="30" cy="31.500" r="29" fill="#000" opacity=".35" />
      <circle cx="30" cy="30" r="29" fill="url(#gcKnob)" />
      {GRIPS.map((a) => <rect key={a} x="28.600" y="2.500" width="2.800" height="7" rx="1.400" fill="#2d3748" opacity=".55" transform={`rotate(${a} 30 30)`} />)}
      <circle cx="30" cy="30" r="19" fill="none" stroke="#2d3748" strokeWidth="1" opacity=".5" />
      <circle cx="30" cy="30" r="15" fill="url(#gcKnobIn)" stroke="#6F5430" strokeWidth="1" />
      <rect x="26" y="5" width="8" height="50" rx="4" fill="#F3DFB5" stroke="#6F5430" strokeWidth="1.200" opacity=".95" />
      <circle cx="30" cy="30" r="5" fill="url(#gcKnob)" stroke="#4a5568" strokeWidth=".8" />
    </svg>
  )
}
