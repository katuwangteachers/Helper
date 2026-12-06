// Stage lamp for the Spotlight skin (plan "skins", S4): a yoke, a vented body, two barn doors and a glowing lens. SkinOverlay swings it to aim at the lit tile.
export default function LampArt() {
  return (
    <svg className="rk-lamp-art" viewBox="0 0 60 78" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lpBody" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#4a5873" /><stop offset=".3" stopColor="#d3deef" /><stop offset=".6" stopColor="#74839e" /><stop offset="1" stopColor="#2f3a50" /></linearGradient>
        <radialGradient id="lpGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#fff3c4" stopOpacity=".95" /><stop offset=".5" stopColor="#ffe9a8" stopOpacity=".45" /><stop offset="1" stopColor="#ffe9a8" stopOpacity="0" /></radialGradient>
        <radialGradient id="lpLens" cx="50%" cy="50%" r="60%"><stop offset="0" stopColor="#fff" /><stop offset=".5" stopColor="#ffe9a8" /><stop offset="1" stopColor="#d9b25a" /></radialGradient>
      </defs>
      <rect x="27" y="0" width="6" height="12" rx="2" fill="url(#lpBody)" />
      <path d="M8 22Q8 10 30 10Q52 10 52 22" fill="none" stroke="#6b7a92" strokeWidth="3" strokeLinecap="round" />
      <rect x="12" y="20" width="36" height="34" rx="7" fill="url(#lpBody)" stroke="#0A1A30" strokeWidth="1" />
      {[26, 30, 34].map((y) => <rect key={y} x="18" y={y} width="24" height="2" rx="1" fill="#0A1A30" opacity=".6" />)}
      <rect x="10" y="52" width="40" height="6" rx="2" fill="#44516a" stroke="#0A1A30" strokeWidth=".8" />
      <path d="M8 58L2 72H14Z" fill="#56637c" stroke="#b9c6da" strokeWidth=".8" /><path d="M52 58L58 72H46Z" fill="#56637c" stroke="#b9c6da" strokeWidth=".8" />
      <rect x="10" y="38" width="40" height="3" fill="#B08D57" opacity=".85" />
      <ellipse cx="30" cy="63" rx="26" ry="12" fill="url(#lpGlow)" /><ellipse cx="30" cy="62" rx="16" ry="6" fill="url(#lpLens)" /><ellipse cx="25" cy="60.6" rx="5" ry="1.6" fill="#fff" opacity=".8" />
    </svg>
  )
}
