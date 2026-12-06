// Lottery drum art (plan "skins", S4): chrome rim with bolts, cage ribs that turn, glass gloss; a chrome tube; a brass tray with a rail and feet.
const BOLTS = [[50, 3.4], [96.6, 50], [50, 96.6], [3.4, 50]]
export function DrumArt() {
  return (
    <svg className="rk-drum-art" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bdRim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f2f6fb" /><stop offset=".45" stopColor="#8fa0b8" /><stop offset="1" stopColor="#3f4b60" /></linearGradient>
        <radialGradient id="bdBolt" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#fff" /><stop offset=".5" stopColor="#aebbd0" /><stop offset="1" stopColor="#4a5568" /></radialGradient>
      </defs>
      <circle cx="50" cy="50" r="47.6" fill="none" stroke="url(#bdRim)" strokeWidth="2.4" />
      <circle cx="50" cy="50" r="45.4" fill="none" stroke="#0A1A30" strokeOpacity=".5" strokeWidth=".8" />
      <g className="bd-ribs" fill="none" stroke="#c9d4e4" strokeOpacity=".5" strokeWidth=".9">
        <ellipse cx="50" cy="50" rx="44" ry="15" /><ellipse cx="50" cy="50" rx="15" ry="44" /><ellipse cx="50" cy="50" rx="34" ry="34" strokeDasharray="2 3" />
      </g>
      {BOLTS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.7" fill="url(#bdBolt)" stroke="#2a3446" strokeWidth=".3" />)}
      <path d="M18 30A36 36 0 0 1 46 14" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M84 62A36 36 0 0 1 66 82" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}
export function PipeArt() {
  return (
    <svg className="rk-pipe-art" viewBox="0 0 60 40" aria-hidden="true" focusable="false">
      <defs><linearGradient id="bdPipe" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#56657b" /><stop offset=".3" stopColor="#f2f6fb" /><stop offset=".6" stopColor="#9fb0c5" /><stop offset="1" stopColor="#56657b" /></linearGradient></defs>
      <rect x="6" y="0" width="48" height="6" rx="2" fill="url(#bdPipe)" stroke="#2a3446" strokeWidth=".6" />
      <path d="M12 6H48V26Q48 36 38 36H22Q12 36 12 26Z" fill="url(#bdPipe)" stroke="#2a3446" strokeWidth=".6" />
      <path d="M16 30Q18 34 24 34H36Q42 34 44 30V12H16Z" fill="#050d18" opacity=".55" />
      <circle cx="9" cy="3" r="1.2" fill="#fff" opacity=".8" /><circle cx="51" cy="3" r="1.2" fill="#fff" opacity=".8" />
    </svg>
  )
}
export function TrayArt() {
  return (
    <svg className="rk-tray-art" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs><linearGradient id="bdTray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F3DFB5" /><stop offset=".45" stopColor="#B08D57" /><stop offset="1" stopColor="#6F5430" /></linearGradient></defs>
      <rect x="0" y="0" width="300" height="24" rx="12" fill="url(#bdTray)" />
      <rect x="10" y="3" width="280" height="4" rx="2" fill="#fff" opacity=".4" />
      <rect x="22" y="12" width="256" height="6" rx="3" fill="#0A1A30" opacity=".35" />
      {[40, 80, 120, 160, 200, 240, 260].map((x) => <circle key={x} cx={x} cy="9" r="1.4" fill="#6F5430" opacity=".6" />)}
    </svg>
  )
}
