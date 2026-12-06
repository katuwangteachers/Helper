// Scratch card art (plan "skins", S3): the printed ticket under the foil: a double brass border, guilloche lines, corner stars,
// a security strip of tiny stars, a perforation with notches, a barcode and a serial. Gradient ids start with "sc".
// The foil itself is the canvas (see SkinOverlay.jsx); here it only gets its sparkle drawn in code.
const wave = (y, a, ph) => { let d = `M0 ${y}`; for (let x = 0; x <= 440; x += 10) d += `L${x} ${(y + Math.sin(x / 22 + ph) * a).toFixed(1)}`; return d }
const BARS = [0, 3, 5, 9, 11, 14, 18, 20, 23, 27, 29, 33, 36, 38]
export default function ScratchArt({ serial = '000417' }) {
  return (
    <svg className="rk-scr-art" viewBox="0 0 440 260" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="scBrass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F3DFB5" /><stop offset=".5" stopColor="#B08D57" /><stop offset="1" stopColor="#6F5430" /></linearGradient>
        <radialGradient id="scPaper" cx="50%" cy="45%" r="75%"><stop offset="0" stopColor="#ffffff" /><stop offset=".6" stopColor="#FFF6DC" /><stop offset="1" stopColor="#F3DFB5" /></radialGradient>
        <pattern id="scGrain" width="6" height="6" patternUnits="userSpaceOnUse"><rect x="1" y="2" width="1" height="1" fill="#8C6B3E" opacity=".18" /><rect x="4" y="5" width="1" height="1" fill="#8C6B3E" opacity=".12" /></pattern>
        <pattern id="scStars" width="14" height="8" patternUnits="userSpaceOnUse"><path d="M7 1l1 2.200 2.400.3-1.800 1.600.5 2.400L7 6.300 4.900 7.500l.5-2.400L3.600 3.500 6 3.200z" fill="#8C6B3E" opacity=".55" /></pattern>
      </defs>
      <rect width="440" height="260" fill="url(#scPaper)" />
      <rect width="440" height="260" fill="url(#scGrain)" />
      <path d={wave(62, 7, 0)} fill="none" stroke="#B08D57" strokeWidth=".8" opacity=".35" /><path d={wave(66, 7, 1)} fill="none" stroke="#B08D57" strokeWidth=".8" opacity=".25" />
      <path d={wave(196, 7, 2)} fill="none" stroke="#B08D57" strokeWidth=".8" opacity=".35" /><path d={wave(200, 7, 3)} fill="none" stroke="#B08D57" strokeWidth=".8" opacity=".25" />
      <rect x="14" y="14" width="412" height="232" rx="14" fill="none" stroke="url(#scBrass)" strokeWidth="3" />
      <rect x="21" y="21" width="398" height="218" rx="10" fill="none" stroke="#B08D57" strokeWidth=".9" opacity=".7" />
      <rect x="28" y="24" width="384" height="8" fill="url(#scStars)" /><rect x="28" y="228" width="384" height="8" fill="url(#scStars)" />
      {[[34, 44], [406, 44], [34, 216], [406, 216]].map(([x, y], i) => <path key={i} d="M0-9L2.400-2.800 9-2.400 3.800 1.800 5.600 8.200 0 4.600-5.600 8.200-3.800 1.800-9-2.400-2.400-2.800Z" transform={`translate(${x} ${y})`} fill="url(#scBrass)" />)}
      <g transform="translate(300 222)">{BARS.map((x, i) => <rect key={i} x={x} y="-12" width={i % 3 ? 1.600 : 2.600} height="10" fill="#4A3210" opacity=".7" />)}</g>
      <text x="40" y="221" fontSize="9" fontFamily="monospace" fill="#4A3210" opacity=".7" letterSpacing="2">{`No. ${serial}`}</text>
      {Array.from({ length: 11 }, (_, i) => <circle key={i} cx="9" cy={26 + i * 20} r="2.600" fill="#0A1A30" opacity=".5" />)}
      <path d="M0 0H440V8Q220 22 0 8Z" fill="#fff" opacity=".18" />
    </svg>
  )
}
