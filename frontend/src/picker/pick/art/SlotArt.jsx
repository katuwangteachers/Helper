// The slot machine's cabinet (plan "skins", S2): chrome bevels, rivets, a diamond-pattern panel, a coin tray with coins.
// Sits first inside .rk-slot (52em x about 30em, so the 520 x 300 box keeps its shapes).
const RIVETS = [[22, 22], [498, 22], [22, 278], [498, 278], [22, 150], [498, 150]]
export default function SlotArt() {
  return (
    <svg className="rk-slot-art" viewBox="0 0 520 300" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="slPanel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1D4376" /><stop offset=".55" stopColor="#0F2440" /><stop offset="1" stopColor="#173A5E" /></linearGradient>
        <linearGradient id="slChromeV" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#5d6c82" /><stop offset=".3" stopColor="#f2f6fb" /><stop offset=".55" stopColor="#9fb0c5" /><stop offset="1" stopColor="#56657b" /></linearGradient>
        <linearGradient id="slBrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F3DFB5" /><stop offset=".5" stopColor="#B08D57" /><stop offset="1" stopColor="#6F5430" /></linearGradient>
        <radialGradient id="slRivet" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#ffffff" /><stop offset=".5" stopColor="#aebbd0" /><stop offset="1" stopColor="#4a5568" /></radialGradient>
        <radialGradient id="slCoin" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#fff3c4" /><stop offset=".6" stopColor="#d9b25a" /><stop offset="1" stopColor="#8c6b3e" /></radialGradient>
        <pattern id="slDia" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M9 1 17 9 9 17 1 9z" fill="none" stroke="#F3DFB5" strokeWidth=".6" opacity=".09" /></pattern>
      </defs>
      <rect width="520" height="300" fill="url(#slPanel)" />
      <rect width="520" height="300" fill="url(#slDia)" />
      <rect x="9" y="30" width="8" height="240" rx="4" fill="url(#slChromeV)" opacity=".9" />
      <rect x="503" y="30" width="8" height="240" rx="4" fill="url(#slChromeV)" opacity=".9" />
      <path d="M0 270h520v30H0z" fill="url(#slBrass)" opacity=".55" />
      <path d="M0 270h520" stroke="#F3DFB5" strokeWidth="1.5" opacity=".7" />
      <path d="M30 10C120 4 400 4 490 10" fill="none" stroke="#fff" strokeWidth="1.4" opacity=".22" strokeLinecap="round" />
      <ellipse cx="260" cy="283" rx="64" ry="9" fill="#050d18" /><ellipse cx="260" cy="281" rx="58" ry="6" fill="#0A1A30" stroke="#6F5430" strokeWidth="1" />
      {[[236, 281], [250, 283], [266, 282], [282, 281], [243, 278], [274, 278]].map(([x, y], i) => (
        <g key={i}><ellipse cx={x} cy={y + 1.500} rx="9" ry="3.500" fill="#6F5430" /><ellipse cx={x} cy={y} rx="9" ry="3.500" fill="url(#slCoin)" stroke="#8c6b3e" strokeWidth=".6" /></g>
      ))}
      {RIVETS.map(([x, y], i) => (<g key={i}><circle cx={x} cy={y + 1} r="6" fill="#000" opacity=".4" /><circle cx={x} cy={y} r="5.500" fill="url(#slRivet)" /><path d={`M${x - 3} ${y}h6`} stroke="#4a5568" strokeWidth="1" /></g>))}
    </svg>
  )
}
